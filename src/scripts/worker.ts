/**
 * 队列 Worker：轮询 jobs 表，执行异步任务。
 *
 *   pnpm worker            # 常驻运行（Docker Compose 的 worker 服务）
 *   pnpm worker:once       # 只跑一轮，适合 cron 触发
 *
 * 任务类型：thumb / moderate / ai_tag / webhook / cdn_purge / reprocess / cleanup
 * 失败自动重试（指数退避），running 超时自动回收。
 */
import { eq } from 'drizzle-orm';
import { db } from '../lib/db';
import { images } from '../lib/db/schema';
import {
  claimJob, completeJob, failJob, reclaimStaleJobs, pruneJobs,
  type JobRow,
} from '../lib/queue';

const WORKER_ID = `worker-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
const POLL_MS = Number(process.env.LARK_WORKER_POLL_MS) || 1500;

async function handleJob(job: JobRow): Promise<void> {
  const p = JSON.parse(job.payload || '{}') as Record<string, unknown>;
  switch (job.type) {
    case 'thumb':
    case 'variant': {
      // 预生成变体：renderVariant 内部命中缓存直接返回，MISS 时自动落盘，天然幂等
      const imageId = Number(p.imageId);
      if (!imageId) return;
      const [img] = await db.select().from(images).where(eq(images.id, imageId)).limit(1);
      if (!img || img.deletedAt) return;
      const { renderVariant, parseTransform } = await import('../lib/imaging');
      const { getDriver } = await import('../lib/drivers');
      const { storages } = await import('../lib/db/schema');
      const [st] = await db.select().from(storages).where(eq(storages.id, img.storageId)).limit(1);
      if (!st) return;
      const spec = parseTransform(new URLSearchParams(String(p.params || 'w=400&f=webp')));
      if (!spec) return;
      const driver = getDriver(st);
      const original = await driver.get(img.pathname);
      await renderVariant(img, original, spec); // 预热缓存
      return;
    }
    case 'moderate': {
      const imageId = Number(p.imageId);
      if (!imageId) return;
      const { moderateImage, applyModerationResult } = await import('../lib/moderation');
      const { getDriver } = await import('../lib/drivers');
      const { storages } = await import('../lib/db/schema');
      const [img] = await db.select().from(images).where(eq(images.id, imageId)).limit(1);
      if (!img || img.deletedAt) return;
      const [st] = await db.select().from(storages).where(eq(storages.id, img.storageId)).limit(1);
      if (!st) return;
      const driver = getDriver(st);
      const buf = await driver.get(img.pathname);
      const result = await moderateImage(buf, img.filename);
      applyModerationResult(imageId, result);
      return;
    }
    case 'ai_tag': {
      const imageId = Number(p.imageId);
      if (!imageId) return;
      const { getAiConfig, aiVision, parseJsonLoose } = await import('../lib/ai');
      const { getDriver } = await import('../lib/drivers');
      const { normalizeTags, setImageTags } = await import('../lib/tags');
      const { storages } = await import('../lib/db/schema');
      const [img] = await db.select().from(images).where(eq(images.id, imageId)).limit(1);
      if (!img || img.deletedAt) return;
      const [st] = await db.select().from(storages).where(eq(storages.id, img.storageId)).limit(1);
      if (!st) return;
      const driver = getDriver(st);
      const buf = await driver.get(img.pathname);
      const cfg = await getAiConfig();
      if (cfg.demo) return; // demo 模式不入队真实 AI 调用
      const raw = await aiVision('为这张图片生成 5 个中文标签，仅返回 JSON：{"tags":["标签1","标签2"]}', buf, img.mimetype, cfg);
      const parsed = parseJsonLoose<{ tags?: string[] }>(raw);
      if (parsed?.tags?.length) setImageTags(imageId, normalizeTags(parsed.tags.join(',')));
      return;
    }
    case 'webhook': {
      const { triggerWebhook } = await import('../lib/webhook');
      triggerWebhook(String(p.event || 'job') as never, (p.payload ?? {}) as Record<string, unknown>);
      return;
    }
    case 'cdn_purge': {
      // 预留：CDN 缓存刷新钩子，可由部署方接入自有 CDN API
      console.info(`[worker:cdn_purge] ${JSON.stringify(p)}`);
      return;
    }
    case 'reprocess': {
      // 复用 reprocess API 内部逻辑过于耦合，这里仅记录待办，实际由 API 同步完成
      console.info(`[worker:reprocess] ${JSON.stringify(p)}`);
      return;
    }
    case 'cleanup': {
      const { runCleanup } = await import('../lib/cleanup');
      await runCleanup();
      return;
    }
    default:
      console.warn(`[worker] 未知任务类型：${job.type}`);
  }
}

async function runOnce(): Promise<number> {
  reclaimStaleJobs();
  let processed = 0;
  for (;;) {
    const job = claimJob(WORKER_ID);
    if (!job) break;
    const started = Date.now();
    try {
      await handleJob(job);
      completeJob(job.id);
      processed += 1;
      console.info(`[worker] ${job.type}#${job.id} 完成 (${Date.now() - started}ms)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failJob(job.id, msg);
      console.error(`[worker] ${job.type}#${job.id} 失败：${msg}`);
    }
  }
  return processed;
}

async function main() {
  const once = process.argv.includes('--once');
  console.info(`[worker] 启动 ${WORKER_ID}，轮询 ${POLL_MS}ms${once ? '（单次模式）' : ''}`);
  if (once) {
    const n = await runOnce();
    console.info(`[worker] 单次模式处理 ${n} 个任务`);
    process.exit(0);
  }
  // 定时清理历史任务
  setInterval(() => {
    try { pruneJobs(); } catch { /* ignore */ }
  }, 60 * 60_000).unref();
  for (;;) {
    try {
      await runOnce();
    } catch (err) {
      console.error('[worker] 轮询异常', err);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

main().catch((err) => {
  console.error('[worker] 致命错误', err);
  process.exit(1);
});

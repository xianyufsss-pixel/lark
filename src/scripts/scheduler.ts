/**
 * 计划任务调度器（cron 容器入口）：按固定周期执行运维任务。
 *
 *   pnpm scheduler        # 常驻调度（Docker Compose 的 scheduler 服务）
 *   pnpm scheduler:once   # 立即执行一轮全部任务后退出（系统 cron 也可调用）
 *
 * 任务：
 *   - cleanup   每 30 分钟：清理过期图片/分享/订单/优惠券
 *   - health    每 10 分钟：存储连通性巡检
 *   - prune     每小时：清理队列历史任务
 *   - backup    每天：导出数据库快照到 data/backups，保留最近 N 份
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../lib/config';

const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const KEEP_BACKUPS = Number(process.env.LARK_KEEP_BACKUPS) || 7;

async function taskCleanup() {
  const { runCleanup } = await import('../lib/cleanup');
  const r = await runCleanup();
  console.info(`[scheduler:cleanup] 图片 ${r.images} 分享 ${r.shares}`);
}

async function taskHealth() {
  const { checkStoragesQuietly } = await import('../lib/health');
  await checkStoragesQuietly();
  console.info('[scheduler:health] 存储巡检完成');
}

async function taskPrune() {
  const { pruneJobs, reclaimStaleJobs } = await import('../lib/queue');
  const reclaimed = reclaimStaleJobs();
  const pruned = pruneJobs();
  console.info(`[scheduler:prune] 回收超时任务 ${reclaimed}，清理历史 ${pruned}`);
}

async function taskBackup() {
  const { exportBackup } = await import('../lib/backup');
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const res = await exportBackup(false); // 默认仅数据库快照，文件多时不打包
  const buf = Buffer.from(await res.arrayBuffer());
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename="([^"]+)"/);
  const name = m?.[1] || `lark-backup-${Date.now()}.zip`;
  fs.writeFileSync(path.join(BACKUP_DIR, name), buf);
  // 保留最近 N 份
  const files = fs.readdirSync(BACKUP_DIR)
    .filter((f) => /^lark-backup-.*\.zip$/.test(f))
    .sort()
    .reverse();
  for (const old of files.slice(KEEP_BACKUPS)) {
    fs.unlinkSync(path.join(BACKUP_DIR, old));
  }
  console.info(`[scheduler:backup] 已保存 ${name} (${(buf.length / 1024).toFixed(0)} KB)`);
}

type Task = { name: string; fn: () => Promise<void>; intervalMs: number };
const MIN = 60_000;
const HOUR = 60 * MIN;

const TASKS: Task[] = [
  { name: 'cleanup', fn: taskCleanup, intervalMs: 30 * MIN },
  { name: 'health', fn: taskHealth, intervalMs: 10 * MIN },
  { name: 'prune', fn: taskPrune, intervalMs: HOUR },
  { name: 'backup', fn: taskBackup, intervalMs: 24 * HOUR },
];

async function runTask(t: Task) {
  const started = Date.now();
  try {
    await t.fn();
  } catch (err) {
    console.error(`[scheduler:${t.name}] 失败：`, err instanceof Error ? err.message : err);
  } finally {
    console.info(`[scheduler:${t.name}] 用时 ${Date.now() - started}ms`);
  }
}

async function main() {
  const once = process.argv.includes('--once');
  console.info(`[scheduler] 启动${once ? '（单次模式）' : '，常驻调度'}`);
  if (once) {
    for (const t of TASKS) await runTask(t);
    process.exit(0);
  }
  // 常驻：启动时先跑一轮，之后按周期
  for (const t of TASKS) {
    void runTask(t);
    setInterval(() => void runTask(t), t.intervalMs).unref();
  }
  // 保持进程存活
  for (;;) await new Promise((r) => setTimeout(r, HOUR));
}

main().catch((err) => {
  console.error('[scheduler] 致命错误', err);
  process.exit(1);
});

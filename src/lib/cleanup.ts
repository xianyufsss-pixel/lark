import { and, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import { db } from './db';
import { auditLogs, images, shares, users } from './db/schema';
import { releaseFiles } from './maintenance';
import { gcStaleChunks } from './chunks';

const BATCH = 200;

/**
 * 清理到期内容：
 * 1. 过了保留期的图片（含文件、记录、用户已用容量）
 * 2. 已过有效期的分享链接
 *
 * 可重复执行，失败不影响下一次。
 */
export async function runCleanup() {
  const now = Date.now();
  let removedImages = 0;

  for (let guard = 0; guard < 50; guard += 1) {
    const rows = await db
      .select({
        id: images.id,
        userId: images.userId,
        storageId: images.storageId,
        pathname: images.pathname,
        size: images.size,
      })
      .from(images)
      .where(and(isNotNull(images.expiresAt), lt(images.expiresAt, now)))
      .limit(BATCH);

    if (rows.length === 0) break;

    const ids = rows.map((r) => r.id);
    await releaseFiles(rows, ids);

    const perUser = new Map<number, number>();
    for (const r of rows) perUser.set(r.userId, (perUser.get(r.userId) ?? 0) + r.size);

    await db.delete(images).where(inArray(images.id, ids));

    for (const [userId, total] of perUser) {
      await db
        .update(users)
        .set({ capacityUsed: sql`max(0, ${users.capacityUsed} - ${total})` })
        .where(sql`${users.id} = ${userId}`);
    }

    removedImages += rows.length;
    if (rows.length < BATCH) break;
  }

  // 过期分享：直接移除，避免长期堆积
  const staleShares = await db
    .select({ id: shares.id })
    .from(shares)
    .where(and(isNotNull(shares.expiresAt), lt(shares.expiresAt, now)))
    .limit(500);

  if (staleShares.length > 0) {
    await db.delete(shares).where(inArray(shares.id, staleShares.map((s) => s.id)));
  }

  // 上传中断残留的分片目录（超过 24h）
  const removedChunks = await gcStaleChunks().catch(() => 0);

  if (removedImages > 0) {
    db.insert(auditLogs)
      .values({
        action: 'cleanup',
        target: `images:${removedImages}`,
        createdAt: now,
      })
      .run();
  }

  return { images: removedImages, shares: staleShares.length, chunks: removedChunks };
}

let loopStarted = false;

/** 进程内定时清理：启动 30 秒后跑一次，之后每 30 分钟一次 */
export function startCleanupLoop() {
  if (loopStarted || process.env.LARK_DISABLE_CRON === '1') return;
  loopStarted = true;

  const tick = () => {
    runCleanup().catch((err) => console.error('[cleanup] 执行失败', err));
  };

  setTimeout(tick, 30_000).unref();
  setInterval(tick, 30 * 60_000).unref();
}

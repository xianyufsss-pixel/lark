import { and, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import { db } from './db';
import { auditLogs, coupons, images, orders, shares, users } from './db/schema';
import { releaseFiles } from './maintenance';
import { gcStaleChunks } from './chunks';
import { checkStoragesQuietly } from './health';
import { getAllSettings } from './settings';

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

  // 回收站：超过保留天数的软删除图片彻底清除
  const map = await getAllSettings();
  const recycleDays = Math.max(1, Number(map.recycle_days) || 7);
  const recycleCutoff = now - recycleDays * 86400_000;
  let purgedTrash = 0;
  for (let guard = 0; guard < 50; guard += 1) {
    const trashed = await db
      .select({ id: images.id, userId: images.userId, storageId: images.storageId, pathname: images.pathname })
      .from(images)
      .where(and(isNotNull(images.deletedAt), lt(images.deletedAt, recycleCutoff)))
      .limit(BATCH);
    if (trashed.length === 0) break;
    await releaseFiles(trashed, trashed.map((t) => t.id));
    await db.delete(images).where(inArray(images.id, trashed.map((t) => t.id)));
    purgedTrash += trashed.length;
    if (trashed.length < BATCH) break;
  }

  // 顺手巡检存储，结果供后台告警
  await checkStoragesQuietly();

  // 订单：30 分钟未支付自动关闭，优惠券核销回滚
  const orderCutoff = now - 30 * 60_000;
  const staleOrders = await db
    .select({ id: orders.id, couponCode: orders.couponCode })
    .from(orders)
    .where(and(eq(orders.status, 'pending'), lt(orders.createdAt, orderCutoff)))
    .limit(500);
  let cancelledOrders = 0;
  for (const o of staleOrders) {
    await db.update(orders).set({ status: 'cancelled' }).where(eq(orders.id, o.id));
    if (o.couponCode) {
      await db
        .update(coupons)
        .set({ used: sql`max(0, ${coupons.used} - 1)` })
        .where(eq(coupons.code, o.couponCode));
    }
    cancelledOrders += 1;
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

  return { images: removedImages, shares: staleShares.length, chunks: removedChunks, trash: purgedTrash, orders: cancelledOrders };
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

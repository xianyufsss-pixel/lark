import { NextRequest } from 'next/server';
import { desc, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, auditLogs, images, shares, storages, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);

  const [totals] = await db
    .select({
      imageCount: sql<number>`count(*)`,
      bytes: sql<number>`coalesce(sum(${images.size}), 0)`,
    })
    .from(images)
    .where(sql`${images.deletedAt} is null`);

  const [trash] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .where(sql`${images.deletedAt} is not null`);

  const [userCount] = await db
    .select({ c: sql<number>`count(*)` })
    .from(users)
    .where(sql`${users.isGuest} = 0`);

  const [guestCount] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .where(sql`${images.deletedAt} is null and ${images.userId} in (select id from users where is_guest = 1)`);
  const [albumCount] = await db.select({ c: sql<number>`count(*)` }).from(albums);
  const [shareCount] = await db.select({ c: sql<number>`count(*)` }).from(shares);
  const [activeShares] = await db
    .select({ c: sql<number>`count(*)` })
    .from(shares)
    .where(sql`${shares.enabled} = 1`);

  const since = Date.now() - 7 * 24 * 3600 * 1000;
  const trend = await db
    .select({
      day: sql<string>`date(${images.createdAt} / 1000, 'unixepoch', 'localtime')`,
      count: sql<number>`count(*)`,
      bytes: sql<number>`coalesce(sum(${images.size}), 0)`,
    })
    .from(images)
    .where(sql`${images.createdAt} >= ${since}`)
    .groupBy(sql`date(${images.createdAt} / 1000, 'unixepoch', 'localtime')`);

  const byStorage = await db
    .select({
      id: storages.id,
      name: storages.name,
      driver: storages.driver,
      count: sql<number>`count(${images.id})`,
      bytes: sql<number>`coalesce(sum(${images.size}), 0)`,
    })
    .from(storages)
    .leftJoin(images, sql`${images.storageId} = ${storages.id} and ${images.deletedAt} is null`)
    .groupBy(storages.id);

  const topUsers = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      count: sql<number>`count(${images.id})`,
      bytes: sql<number>`coalesce(sum(${images.size}), 0)`,
    })
    .from(users)
    .leftJoin(images, sql`${images.userId} = ${users.id} and ${images.deletedAt} is null`)
    .where(sql`${users.isGuest} = 0`)
    .groupBy(users.id)
    .orderBy(desc(sql`coalesce(sum(${images.size}), 0)`))
    .limit(5);

  const logs = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      target: auditLogs.target,
      userId: auditLogs.userId,
      userName: users.name,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, sql`${users.id} = ${auditLogs.userId}`)
    .orderBy(desc(auditLogs.createdAt))
    .limit(40);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const [today] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .where(sql`${images.createdAt} >= ${todayStart.getTime()}`);

  return apiOk({
    totals: {
      images: Number(totals?.imageCount ?? 0),
      bytes: Number(totals?.bytes ?? 0),
      trash: Number(trash?.c ?? 0),
      users: Number(userCount?.c ?? 0),
      albums: Number(albumCount?.c ?? 0),
      shares: Number(shareCount?.c ?? 0),
      active_shares: Number(activeShares?.c ?? 0),
      today_uploads: Number(today?.c ?? 0),
      guest_images: Number(guestCount?.c ?? 0),
    },
    trend: trend.map((t) => ({ day: t.day, count: Number(t.count), bytes: Number(t.bytes) })),
    storages: byStorage.map((s) => ({
      id: s.id,
      name: s.name,
      driver: s.driver,
      count: Number(s.count),
      bytes: Number(s.bytes),
    })),
    top_users: topUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      count: Number(u.count),
      bytes: Number(u.bytes),
    })),
    logs: logs.map((l) => ({
      id: l.id,
      action: l.action,
      target: l.target,
      user_name: l.userName || '系统',
      created_at: l.createdAt,
    })),
  });
}

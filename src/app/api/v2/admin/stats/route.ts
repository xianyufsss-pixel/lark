import { NextRequest } from 'next/server';
import { desc, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, auditLogs, images, shares, storages, users, roleGroups } from '@/lib/db/schema';
import { getAllSettings } from '@/lib/settings';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { readHealth } from '@/lib/health';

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

  const [pendingCount] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .where(sql`${images.reviewStatus} = 'pending' and ${images.deletedAt} is null`);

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

  const sp = req.nextUrl.searchParams;
  const days = [7, 30, 90].includes(Number(sp.get('days'))) ? Number(sp.get('days')) : 30;
  const since = Date.now() - days * 24 * 3600 * 1000;
  const rawTrend = await db
    .select({
      day: sql<string>`date(${images.createdAt} / 1000, 'unixepoch', 'localtime')`,
      count: sql<number>`count(*)`,
      bytes: sql<number>`coalesce(sum(${images.size}), 0)`,
    })
    .from(images)
    .where(sql`${images.createdAt} >= ${since}`)
    .groupBy(sql`date(${images.createdAt} / 1000, 'unixepoch', 'localtime')`);

  // 补齐没有上传的日期，前端可以直接画连续折线
  const byDay = new Map(rawTrend.map((t) => [t.day, t]));
  const trend: { day: string; count: number; bytes: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const hit = byDay.get(key);
    trend.push({ day: key, count: Number(hit?.count ?? 0), bytes: Number(hit?.bytes ?? 0) });
  }

  // 优化收益：原始体积与实际落盘体积的差额
  const [saving] = await db
    .select({
      original: sql<number>`coalesce(sum(${images.originalSize}), 0)`,
      stored: sql<number>`coalesce(sum(${images.size}), 0)`,
      views: sql<number>`coalesce(sum(${images.views}), 0)`,
    })
    .from(images)
    .where(sql`${images.deletedAt} is null`);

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

  const health = await readHealth();

  // 配额预警：容量使用率超过阈值的用户
  const settingsMap = await getAllSettings();
  const warnPercent = Math.max(1, Number(settingsMap.quota_warn_percent) || 85);
  const quotaRows = await db
    .select({
      id: users.id,
      name: users.name,
      used: sql<number>`coalesce((select sum(i.size) from images i where i.user_id = ${users.id} and i.deleted_at is null), 0)`,
      max: roleGroups.maxCapacity,
      bonus: sql<number>`coalesce((select s.bonus_capacity from subscriptions s where s.user_id = ${users.id} and (s.expires_at is null or s.expires_at > ${Date.now()})), 0)`,
    })
    .from(users)
    .innerJoin(roleGroups, sql`${users.roleGroupId} = ${roleGroups.id}`)
    .where(sql`${users.isGuest} = 0 and ${users.isAdmin} = 0`);
  const quotaAlerts = quotaRows
    .map((r) => {
      const cap = Number(r.max) > 0 ? Number(r.max) + Number(r.bonus) : Number(r.bonus);
      const percent = cap > 0 ? Math.round((Number(r.used) / cap) * 100) : 0;
      return { id: r.id, name: r.name, used: Number(r.used), max: cap, percent };
    })
    .filter((r) => r.max > 0 && r.percent >= warnPercent)
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 20);

  return apiOk({
    health,
    quota_alerts: quotaAlerts,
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
      pending_review: Number(pendingCount?.c ?? 0),
      views: Number(saving?.views ?? 0),
      saved_bytes: Math.max(0, Number(saving?.original ?? 0) - Number(saving?.stored ?? 0)),
    },
    days,
    trend,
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

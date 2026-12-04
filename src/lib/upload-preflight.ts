import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from './db';
import { images, type RoleGroup, type User } from './db/schema';
import { getRoleGroup } from './roles';
import { countRecentByUser } from './audit';
import { hit } from './limits';

export type Preflight = { ok: true; group: RoleGroup | null } | { ok: false; message: string; status?: number };

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * 上传前的统一闸门：频次、每小时、每日配额。
 * 直传与分片合并共用，保证两条链路的风控口径一致。
 */
export async function uploadPreflight(user: User): Promise<Preflight> {
  const group = await getRoleGroup(user.roleGroupId);

  const rate = hit(`upload:${user.id}`, group?.ratePerMin ?? 60);
  if (!rate.ok) return { ok: false, message: `上传过于频繁，请 ${rate.retryAfter} 秒后重试` };

  if (group?.ratePerHour && group.ratePerHour > 0) {
    const used = countRecentByUser('upload', user.id, Date.now() - 3600_000);
    if (used >= group.ratePerHour) {
      return { ok: false, message: `已达到每小时上传上限（${group.ratePerHour} 张），请稍后再试`, status: 429 };
    }
  }

  if (group?.ratePerDay && group.ratePerDay > 0) {
    const [today] = await db
      .select({ c: sql<number>`count(*)` })
      .from(images)
      .where(and(eq(images.userId, user.id), gte(images.createdAt, startOfToday())));
    if (Number(today?.c ?? 0) >= group.ratePerDay) {
      return { ok: false, message: `已达到今日上传上限（${group.ratePerDay} 张），请明天再来` };
    }
  }

  return { ok: true, group };
}

import { eq, and, sql } from 'drizzle-orm';
import { db } from './db';
import { aiUsage, users, roleGroups } from './db/schema';

/**
 * AI 功能配额：按角色组 permissions JSON 中的 ai_daily_limit 控制每日次数。
 * -1 = 禁用；0 或缺失 = 不限；正数 = 每日上限。
 * 管理员不受限。
 */

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function aiDailyLimit(userId: number): Promise<number> {
  const [row] = await db
    .select({ isAdmin: users.isAdmin, permissions: roleGroups.permissions })
    .from(users)
    .leftJoin(roleGroups, eq(users.roleGroupId, roleGroups.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (row?.isAdmin) return 0;
  if (!row?.permissions) return 0;
  try {
    const parsed = JSON.parse(row.permissions) as Record<string, unknown>;
    const v = Number(parsed.ai_daily_limit);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export async function usedToday(userId: number, kind: string): Promise<number> {
  const [row] = await db
    .select({ count: aiUsage.count })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, todayKey()), eq(aiUsage.kind, kind)))
    .limit(1);
  return row?.count ?? 0;
}

export async function checkAiQuota(userId: number, kind = 'tags'): Promise<{ allowed: boolean; reason?: string; limit: number; used: number }> {
  const limit = await aiDailyLimit(userId);
  if (limit === -1) return { allowed: false, reason: '当前角色组未开放 AI 功能', limit, used: 0 };
  if (limit === 0) return { allowed: true, limit, used: 0 };
  const used = await usedToday(userId, kind);
  if (used >= limit) return { allowed: false, reason: `今日 AI 次数已用完（${limit} 次）`, limit, used };
  return { allowed: true, limit, used };
}

export async function consumeAiQuota(userId: number, kind = 'tags') {
  const day = todayKey();
  db.insert(aiUsage)
    .values({ userId, day, kind, count: 1 })
    .onConflictDoUpdate({
      target: [aiUsage.userId, aiUsage.day, aiUsage.kind],
      set: { count: sql`${aiUsage.count} + 1` },
    })
    .run();
}

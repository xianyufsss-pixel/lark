import { NextRequest } from 'next/server';
import { and, desc, eq, like, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { auditLogs, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk, paginate } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACTIONS = [
  'upload',
  'guest_upload',
  'image.delete',
  'image.purge',
  'auth.login',
  'auth.login_failed',
  'auth.register',
  'auth.logout',
  'admin.user.update',
  'admin.user.delete',
  'admin.settings',
  'admin.storage',
  'report.handle',
] as const;

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('需要管理员权限', 403);

  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const perPage = Math.min(200, Math.max(10, Number(sp.get('per_page')) || 50));
  const action = sp.get('action')?.trim();
  const keyword = sp.get('q')?.trim();

  const conds = [];
  if (action && action !== 'all') conds.push(eq(auditLogs.action, action));
  if (keyword) {
    conds.push(or(like(auditLogs.target, `%${keyword}%`), like(auditLogs.ip, `%${keyword}%`)));
  }
  const where = conds.length ? and(...conds) : undefined;

  const [countRow] = await db.select({ c: sql<number>`count(*)` }).from(auditLogs).where(where);
  const total = Number(countRow?.c ?? 0);

  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      target: auditLogs.target,
      ip: auditLogs.ip,
      createdAt: auditLogs.createdAt,
      userId: auditLogs.userId,
      userName: users.name,
      userEmail: users.email,
    })
    .from(auditLogs)
    .leftJoin(users, sql`${users.id} = ${auditLogs.userId}`)
    .where(where)
    .orderBy(desc(auditLogs.id))
    .limit(perPage)
    .offset((page - 1) * perPage);

  // 动作分布：一次查询拿全，供筛选器显示数量
  const groups = await db
    .select({ action: auditLogs.action, c: sql<number>`count(*)` })
    .from(auditLogs)
    .groupBy(auditLogs.action);

  return apiOk({
    data: rows.map((r) => ({
      id: r.id,
      action: r.action,
      target: r.target,
      ip: r.ip,
      created_at: r.createdAt,
      user: r.userId ? { id: r.userId, name: r.userName || '已删除用户', email: r.userEmail || '' } : null,
    })),
    meta: paginate(page, perPage, total),
    actions: groups.map((g) => ({ action: g.action, count: Number(g.c) })),
    known_actions: ACTIONS,
  });
}

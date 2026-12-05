import { NextRequest } from 'next/server';
import { desc, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { activateOrder } from '@/lib/billing';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);
  const rows = await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(200);
  const userIds = [...new Set(rows.map((r) => r.userId))];
  const userRows = userIds.length
    ? await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, userIds))
    : [];
  const userMap = new Map(userRows.map((u) => [u.id, u]));
  return apiOk({
    data: rows.map((o) => ({
      ...o,
      user: userMap.get(o.userId) ?? null,
    })),
  });
}

/** 管理员手动确认收款并激活 */
export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as { id?: number };
  const id = Number(body.id);
  if (!id) return apiError('缺少订单 id', 422);
  const ok = activateOrder(id);
  if (!ok) return apiError('订单不存在或已处理', 404);
  return apiOk({ id, paid: true });
}

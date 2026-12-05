import { NextRequest } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { plans, roleGroups } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);
  const rows = await db.select().from(plans).orderBy(asc(plans.sortOrder), asc(plans.id));
  return apiOk({ data: rows });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name ?? '').trim();
  if (!name) return apiError('请填写套餐名称', 422);
  const roleGroupId = Number(body.role_group_id) || null;
  if (roleGroupId) {
    const [g] = await db.select().from(roleGroups).where(eq(roleGroups.id, roleGroupId)).limit(1);
    if (!g) return apiError('角色组不存在', 422);
  }
  const [created] = await db
    .insert(plans)
    .values({
      name,
      description: String(body.description ?? '').trim().slice(0, 300),
      price: Math.max(0, Math.round(Number(body.price) || 0)),
      days: Math.max(0, Math.round(Number(body.days) || 30)),
      roleGroupId,
      bonusCapacity: Math.max(0, Math.round(Number(body.bonus_capacity) || 0)),
      enabled: body.enabled === undefined ? 1 : body.enabled ? 1 : 0,
      sortOrder: Math.round(Number(body.sort_order) || 0),
      createdAt: Date.now(),
    })
    .returning();
  return apiOk({ id: created.id });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = Number(body.id);
  if (!id) return apiError('缺少 id', 422);
  const patch: Record<string, unknown> = {};
  for (const [k, col] of Object.entries({
    name: 'name', description: 'description', price: 'price', days: 'days',
    bonus_capacity: 'bonusCapacity', sort_order: 'sortOrder',
  })) {
    if (body[k] !== undefined) patch[col] = typeof body[k] === 'number' || k === 'price' || k === 'days' || k === 'bonus_capacity' || k === 'sort_order'
      ? Math.max(0, Math.round(Number(body[k]) || 0))
      : String(body[k]);
  }
  if (body.enabled !== undefined) patch.enabled = body.enabled ? 1 : 0;
  if (body.role_group_id !== undefined) patch.roleGroupId = Number(body.role_group_id) || null;
  if (Object.keys(patch).length === 0) return apiError('没有需要更新的字段', 422);
  await db.update(plans).set(patch).where(eq(plans.id, id));
  return apiOk({ id, updated: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少 id', 422);
  await db.delete(plans).where(eq(plans.id, id));
  return apiOk({ id, deleted: true });
}

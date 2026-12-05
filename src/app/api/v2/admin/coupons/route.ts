import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { coupons } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);
  const rows = await db.select().from(coupons).orderBy(desc(coupons.createdAt));
  return apiOk({ data: rows });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const code = String(body.code ?? '').trim().toUpperCase();
  if (!code) return apiError('请填写优惠码', 422);
  const [exists] = await db.select({ id: coupons.id }).from(coupons).where(eq(coupons.code, code)).limit(1);
  if (exists) return apiError('优惠码已存在', 409);
  const [created] = await db
    .insert(coupons)
    .values({
      code,
      type: body.type === 'percent' ? 'percent' : 'fixed',
      value: Math.max(0, Math.round(Number(body.value) || 0)),
      minAmount: Math.max(0, Math.round(Number(body.min_amount) || 0)),
      maxUse: Math.max(0, Math.round(Number(body.max_use) || 0)),
      expiresAt: body.expires_at ? Number(body.expires_at) : null,
      enabled: body.enabled === undefined ? 1 : body.enabled ? 1 : 0,
      createdAt: Date.now(),
    })
    .returning();
  return apiOk({ id: created.id, code: created.code });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少 id', 422);
  await db.delete(coupons).where(eq(coupons.id, id));
  return apiOk({ id, deleted: true });
}

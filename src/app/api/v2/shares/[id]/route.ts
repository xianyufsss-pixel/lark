import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { shares } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { hashPassword } from '@/lib/crypto';
import { shareState } from '@/lib/shares';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const { id } = await ctx.params;
  const shareId = Number(id);
  if (!shareId) return apiError('无效的分享 id', 422);

  const [row] = await db
    .select()
    .from(shares)
    .where(and(eq(shares.id, shareId), eq(shares.userId, auth.user.id)))
    .limit(1);
  if (!row) return apiError('分享不存在', 404);

  const body = (await req.json().catch(() => ({}))) as {
    enabled?: boolean;
    password?: string;
    expires_in?: number | null;
    max_views?: number;
    reset_views?: boolean;
  };

  const patch: Record<string, unknown> = {};
  if (typeof body.enabled === 'boolean') patch.enabled = body.enabled ? 1 : 0;
  if (typeof body.password === 'string') {
    const pwd = body.password.trim();
    patch.password = pwd ? hashPassword(pwd) : '';
  }
  if (body.expires_in !== undefined) {
    const seconds = Number(body.expires_in) || 0;
    patch.expiresAt = seconds > 0 ? Date.now() + seconds * 1000 : null;
  }
  if (body.max_views !== undefined) patch.maxViews = Math.max(0, Number(body.max_views) || 0);
  if (body.reset_views) patch.views = 0;

  if (Object.keys(patch).length === 0) return apiError('没有需要更新的字段', 422);

  const [updated] = await db.update(shares).set(patch).where(eq(shares.id, shareId)).returning();

  return apiOk({
    id: updated.id,
    enabled: !!updated.enabled,
    has_password: !!updated.password,
    expires_at: updated.expiresAt,
    max_views: updated.maxViews,
    views: updated.views,
    state: shareState(updated),
  });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const { id } = await ctx.params;
  const shareId = Number(id);
  if (!shareId) return apiError('无效的分享 id', 422);

  await db.delete(shares).where(and(eq(shares.id, shareId), eq(shares.userId, auth.user.id)));
  return apiOk({ id: shareId });
}

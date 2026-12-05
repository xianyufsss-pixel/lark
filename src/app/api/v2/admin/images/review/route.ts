import { NextRequest } from 'next/server';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 批量审核图片。
 * 通过时一并置为公开（审核模式下的上传一律先落成私有），拒绝则保持私有并在列表中标记。
 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可审核图片', 403);

  const body = (await req.json().catch(() => ({}))) as {
    ids?: number[];
    action?: 'approve' | 'reject' | 'reset';
  };
  const ids = (body.ids ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return apiError('请提供要审核的图片 id', 422);

  const action = body.action;
  if (action !== 'approve' && action !== 'reject' && action !== 'reset') {
    return apiError('action 只能是 approve / reject / reset', 422);
  }

  const now = Date.now();
  const patch =
    action === 'approve'
      ? { reviewStatus: 'approved', isPublic: 1, reviewedBy: auth.user.id, reviewedAt: now }
      : action === 'reject'
        ? { reviewStatus: 'rejected', isPublic: 0, reviewedBy: auth.user.id, reviewedAt: now }
        : { reviewStatus: 'approved', isPublic: 0, reviewedBy: null, reviewedAt: null };

  const result = await db
    .update(images)
    .set(patch)
    .where(and(inArray(images.id, ids), eq(images.status, 'active')))
    .returning({ id: images.id });

  logAction({
    userId: auth.user.id,
    action: `image.${action}`,
    target: `${result.length} 张 #${ids.slice(0, 5).join(',')}`,
    req,
  });

  return apiOk({ updated: result.length, action });
}

/** 待审数量，用于后台角标 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可查看', 403);

  const [row] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .where(sql`${images.reviewStatus} = 'pending' and ${images.deletedAt} is null`);

  return apiOk({ pending: Number(row?.c ?? 0) });
}

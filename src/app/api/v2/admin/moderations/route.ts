import { NextRequest } from 'next/server';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, moderationLogs, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk, paginate, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';
import { logAction } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 违规记录列表：默认只看非 pass（违规 / 疑似违规） */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('需要管理员权限', 403);

  const sp = req.nextUrl.searchParams;
  const level = sp.get('level') || 'violation'; // violation: 非 pass；all: 全部
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const perPage = Math.min(100, Math.max(10, Number(sp.get('per_page')) || 30));

  const conds = level === 'all' ? [] : [ne(moderationLogs.label, 'pass')];
  const where = conds.length ? and(...conds) : undefined;

  const [countRow] = await db.select({ c: sql<number>`count(*)` }).from(moderationLogs).where(where);
  const total = Number(countRow?.c ?? 0);

  const rows = await db
    .select({
      id: moderationLogs.id,
      imageId: moderationLogs.imageId,
      label: moderationLogs.label,
      score: moderationLogs.score,
      provider: moderationLogs.provider,
      detail: moderationLogs.detail,
      action: moderationLogs.action,
      createdAt: moderationLogs.createdAt,
      image: images,
      authorName: users.name,
    })
    .from(moderationLogs)
    .leftJoin(images, eq(images.id, moderationLogs.imageId))
    .leftJoin(users, eq(users.id, images.userId))
    .where(where)
    .orderBy(desc(moderationLogs.id))
    .limit(perPage)
    .offset((page - 1) * perPage);

  const origin = requestOrigin(req);

  return apiOk({
    data: rows.map((r) => ({
      id: r.id,
      image_id: r.imageId,
      label: r.label,
      score: r.score,
      provider: r.provider,
      detail: r.detail,
      action: r.action,
      created_at: r.createdAt,
      author: r.authorName || '—',
      image: r.image ? serializeImage(r.image, null, origin) : null,
    })),
    meta: paginate(page, perPage, total),
  });
}

/**
 * 处理违规记录：
 * - release 放行：图片标记 approved
 * - reject 拒绝：图片标记 rejected
 * - delete 删除图片（软删除）并同步标记 rejected
 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('需要管理员权限', 403);

  const body = (await req.json().catch(() => ({}))) as { id?: number; action?: string };
  const id = Number(body.id);
  const action = body.action || '';
  if (!id) return apiError('缺少记录 id', 422);
  if (!['release', 'reject', 'delete'].includes(action)) return apiError('不支持的处理动作', 422);

  const [row] = await db.select().from(moderationLogs).where(eq(moderationLogs.id, id)).limit(1);
  if (!row) return apiError('记录不存在', 404);
  if (row.action === 'released' || row.action === 'deleted') return apiError('该记录已处理', 409);

  const now = Date.now();
  const imgAction = action === 'release' ? 'approved' : 'rejected';

  if (action === 'delete') {
    await db
      .update(images)
      .set({ deletedAt: now, reviewStatus: 'rejected', reviewedBy: auth.user.id, reviewedAt: now })
      .where(eq(images.id, row.imageId))
      .run();
  } else {
    await db
      .update(images)
      .set({ reviewStatus: imgAction, reviewedBy: auth.user.id, reviewedAt: now })
      .where(eq(images.id, row.imageId))
      .run();
  }

  db.update(moderationLogs)
    .set({ action: action === 'release' ? 'released' : action === 'reject' ? 'rejected' : 'deleted' })
    .where(eq(moderationLogs.id, id))
    .run();

  try {
    logAction({ userId: auth.user.id, action: action === 'delete' ? 'moderation.delete' : `moderation.${action}`, target: `image:${row.imageId}` });
  } catch { /* ignore */ }

  return apiOk({ id, action });
}

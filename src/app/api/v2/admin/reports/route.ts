import { NextRequest } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, reports, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk, paginate, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';
import { logAction } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('需要管理员权限', 403);

  const sp = req.nextUrl.searchParams;
  const status = sp.get('status') || 'pending';
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const perPage = Math.min(100, Math.max(10, Number(sp.get('per_page')) || 30));

  const conds = status === 'all' ? [] : [eq(reports.status, status)];
  const where = conds.length ? and(...conds) : undefined;

  const [countRow] = await db.select({ c: sql<number>`count(*)` }).from(reports).where(where);
  const total = Number(countRow?.c ?? 0);

  const rows = await db
    .select({
      id: reports.id,
      reason: reports.reason,
      detail: reports.detail,
      ip: reports.ip,
      status: reports.status,
      createdAt: reports.createdAt,
      imageId: reports.imageId,
      image: images,
      authorName: users.name,
    })
    .from(reports)
    .leftJoin(images, eq(images.id, reports.imageId))
    .leftJoin(users, eq(users.id, images.userId))
    .where(where)
    .orderBy(desc(reports.id))
    .limit(perPage)
    .offset((page - 1) * perPage);

  const origin = requestOrigin(req);

  return apiOk({
    data: rows.map((r) => ({
      id: r.id,
      reason: r.reason,
      detail: r.detail,
      ip: r.ip,
      status: r.status,
      created_at: r.createdAt,
      author: r.authorName || '—',
      image: r.image ? serializeImage(r.image, null, origin) : null,
    })),
    meta: paginate(page, perPage, total),
  });
}

/** 处理举报：takedown 下架图片，reject 驳回 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('需要管理员权限', 403);

  const body = (await req.json().catch(() => ({}))) as { id?: number; action?: string };
  const id = Number(body.id);
  const action = body.action === 'reject' ? 'reject' : 'takedown';
  if (!id) return apiError('缺少举报 id', 422);

  const [row] = await db.select().from(reports).where(eq(reports.id, id)).limit(1);
  if (!row) return apiError('举报不存在', 404);
  if (row.status !== 'pending') return apiError('该举报已处理', 409);

  const now = Date.now();

  if (action === 'takedown') {
    await db.update(images).set({ isPublic: 0 }).where(eq(images.id, row.imageId));
    // 同一张图的其他待处理举报一并结案
    await db
      .update(reports)
      .set({ status: 'resolved', handledAt: now, handledBy: auth.user.id })
      .where(and(eq(reports.imageId, row.imageId), eq(reports.status, 'pending')));
  } else {
    await db
      .update(reports)
      .set({ status: 'rejected', handledAt: now, handledBy: auth.user.id })
      .where(eq(reports.id, id));
  }

  logAction({
    userId: auth.user.id,
    action: 'report.handle',
    target: `report:${id} ${action} image:${row.imageId}`,
    req,
  });

  return apiOk({ handled: action });
}

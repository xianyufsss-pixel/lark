import { NextRequest } from 'next/server';
import { and, desc, eq, inArray, isNull, isNotNull, like, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { findGuestUser } from '@/lib/guest';
import { releaseFiles } from '@/lib/maintenance';
import { apiError, apiOk, paginate, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const perPage = Math.min(100, Math.max(1, Number(sp.get('per_page')) || 24));
  const albumId = sp.get('album_id');
  const keyword = sp.get('q')?.trim();
  const trash = sp.get('trash') === '1';
  const owner = sp.get('owner');

  // 管理员可以按「游客上传」维度筛选，便于清理公开上传
  let ownerId = auth.user.id;
  if (owner === 'guest') {
    if (!auth.user.isAdmin) return apiError('仅管理员可查看游客上传', 403);
    const guest = await findGuestUser();
    if (!guest) return apiOk({ data: [], meta: paginate(1, perPage, 0) });
    ownerId = guest.id;
  }

  const conds = [eq(images.userId, ownerId)];
  conds.push(trash ? isNotNull(images.deletedAt) : isNull(images.deletedAt));
  if (albumId) conds.push(eq(images.albumId, Number(albumId)));
  if (keyword) conds.push(like(images.filename, `%${keyword}%`));

  const where = and(...conds);

  const [countRow] = await db.select({ c: sql<number>`count(*)` }).from(images).where(where);
  const total = Number(countRow?.c ?? 0);

  const rows = await db
    .select()
    .from(images)
    .where(where)
    .orderBy(desc(images.createdAt))
    .limit(perPage)
    .offset((page - 1) * perPage);

  const storageIds = [...new Set(rows.map((r) => r.storageId))];
  const storageRows = storageIds.length
    ? await db.select().from(storages).where(inArray(storages.id, storageIds))
    : [];
  const storageMap = new Map(storageRows.map((s) => [s.id, s]));
  const origin = requestOrigin(req);

  return apiOk({
    data: rows.map((r) => serializeImage(r, storageMap.get(r.storageId) ?? null, origin)),
    meta: paginate(page, perPage, total),
  });
}

/** 批量操作：删除 / 彻底删除 / 从回收站恢复 */
export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as {
    ids?: number[];
    force?: boolean;
    restore?: boolean;
  };
  const ids = (body.ids ?? []).map(Number).filter((n) => Number.isFinite(n));
  if (ids.length === 0) return apiError('请提供要操作的图片 id', 422);

  let ownerId = auth.user.id;
  const owner = new URL(req.url).searchParams.get('owner');
  if (owner === 'guest') {
    if (!auth.user.isAdmin) return apiError('仅管理员可管理游客上传', 403);
    const guest = await findGuestUser();
    if (!guest) return apiError('没有可操作的图片', 404);
    ownerId = guest.id;
  }

  const rows = await db
    .select()
    .from(images)
    .where(and(eq(images.userId, ownerId), inArray(images.id, ids)));

  if (rows.length === 0) return apiError('没有可操作的图片', 404);

  const totalSize = rows.reduce((sum, r) => sum + r.size, 0);
  const now = Date.now();

  if (body.restore) {
    await db.update(images).set({ deletedAt: null }).where(inArray(images.id, rows.map((r) => r.id)));
    db.update(users)
      .set({ capacityUsed: sql`${users.capacityUsed} + ${totalSize}` })
      .where(eq(users.id, ownerId))
      .run();
    return apiOk({ restored: rows.length });
  }

  if (body.force) {
    const deletingIds = rows.map((r) => r.id);
    await releaseFiles(rows, deletingIds);
    await db.delete(images).where(inArray(images.id, deletingIds));
    return apiOk({ purged: rows.length });
  }

  await db.update(images).set({ deletedAt: now }).where(inArray(images.id, rows.map((r) => r.id)));
  db.update(users)
    .set({ capacityUsed: sql`max(0, ${users.capacityUsed} - ${totalSize})` })
    .where(eq(users.id, ownerId))
    .run();
  return apiOk({ trashed: rows.length });
}

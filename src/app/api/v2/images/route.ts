import { NextRequest } from 'next/server';
import { and, asc, desc, eq, gte, inArray, isNull, isNotNull, like, lte, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { findGuestUser } from '@/lib/guest';
import { imageIdsByTag } from '@/lib/tags';
import { releaseFiles } from '@/lib/maintenance';
import { apiError, apiOk, paginate, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';
import { logAction } from '@/lib/audit';
import { tagsForImages } from '@/lib/tags';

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
  const scope = sp.get('scope');
  const userFilter = sp.get('user_id');

  // 管理员两种越权视图：scope=all 看全站，owner=guest 只看游客上传
  let ownerId: number | null = auth.user.id;
  if (scope === 'all') {
    if (!auth.user.isAdmin) return apiError('仅管理员可查看全部图片', 403);
    ownerId = null;
  } else if (owner === 'guest') {
    if (!auth.user.isAdmin) return apiError('仅管理员可查看游客上传', 403);
    const guest = await findGuestUser();
    if (!guest) return apiOk({ data: [], meta: paginate(1, perPage, 0) });
    ownerId = guest.id;
  }

  const folderParam = sp.get('folder_id');
  const review = sp.get('review');
  const tag = sp.get('tag')?.trim();
  const minSize = Number(sp.get('min_size'));
  const maxSize = Number(sp.get('max_size'));
  const from = Number(sp.get('from'));
  const to = Number(sp.get('to'));
  const sortKey = sp.get('sort') || 'created';
  const order = sp.get('order') === 'asc' ? 'asc' : 'desc';

  const conds = [];
  if (ownerId !== null) conds.push(eq(images.userId, ownerId));
  else if (userFilter && Number.isFinite(Number(userFilter))) conds.push(eq(images.userId, Number(userFilter)));
  conds.push(trash ? isNotNull(images.deletedAt) : isNull(images.deletedAt));
  if (albumId) conds.push(eq(images.albumId, Number(albumId)));
  if (folderParam !== null && folderParam !== '') {
    if (folderParam === '0') conds.push(isNull(images.folderId));
    else conds.push(eq(images.folderId, Number(folderParam)));
  }
  if (keyword) {
    const kw = `%${keyword}%`;
    const tagIds = imageIdsByTag(keyword);
    conds.push(
      or(
        like(images.filename, kw),
        like(images.exif, kw),
        tagIds.length ? inArray(images.id, tagIds) : sql`0 = 1`,
      )!,
    );
  }
  if (review && ['pending', 'approved', 'rejected'].includes(review)) {
    conds.push(eq(images.reviewStatus, review));
  }
  if (tag) {
    const ids = imageIdsByTag(tag);
    conds.push(ids.length > 0 ? inArray(images.id, ids) : sql`0 = 1`);
  }
  if (Number.isFinite(minSize) && minSize > 0) conds.push(gte(images.size, minSize));
  if (Number.isFinite(maxSize) && maxSize > 0) conds.push(lte(images.size, maxSize));
  if (Number.isFinite(from) && from > 0) conds.push(gte(images.createdAt, from));
  if (Number.isFinite(to) && to > 0) conds.push(lte(images.createdAt, to));

  const where = and(...conds);

  const [countRow] = await db.select({ c: sql<number>`count(*)` }).from(images).where(where);
  const total = Number(countRow?.c ?? 0);

  const sortColumn =
    sortKey === 'size' ? images.size : sortKey === 'views' ? images.views : images.createdAt;
  const rows = await db
    .select()
    .from(images)
    .where(where)
    .orderBy(order === 'asc' ? asc(sortColumn) : desc(sortColumn))
    .limit(perPage)
    .offset((page - 1) * perPage);

  const storageIds = [...new Set(rows.map((r) => r.storageId))];
  const storageRows = storageIds.length
    ? await db.select().from(storages).where(inArray(storages.id, storageIds))
    : [];
  const storageMap = new Map(storageRows.map((s) => [s.id, s]));
  const origin = requestOrigin(req);

  // 全站视图补上上传者，便于管理员定位
  const ownerMap = new Map<number, { id: number; name: string; email: string; is_guest: boolean }>();
  if (ownerId === null && rows.length > 0) {
    const ownerIds = [...new Set(rows.map((r) => r.userId))];
    const ownerRows = await db
      .select({ id: users.id, name: users.name, email: users.email, isGuest: users.isGuest })
      .from(users)
      .where(inArray(users.id, ownerIds));
    for (const u of ownerRows) {
      ownerMap.set(u.id, { id: u.id, name: u.name, email: u.email, is_guest: !!u.isGuest });
    }
  }

  const tagMap = tagsForImages(rows.map((r) => r.id));

  return apiOk({
    data: rows.map((r) => ({
      ...serializeImage(r, storageMap.get(r.storageId) ?? null, origin),
      owner: ownerMap.get(r.userId) ?? null,
      tags: tagMap.get(r.id) ?? [],
    })),
    meta: paginate(page, perPage, total),
  });
}

/** 批量移动：把选中的图片移到指定文件夹或相册 */
export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as {
    ids?: number[];
    folder_id?: number | null;
    album_id?: number | null;
  };
  const ids = (body.ids ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return apiError('请先选择图片', 422);

  const patch: Record<string, unknown> = {};
  if (body.folder_id !== undefined) {
    const fid = body.folder_id ? Number(body.folder_id) : null;
    if (fid) {
      const { folders } = await import('@/lib/db/schema');
      const [owned] = await db
        .select({ id: folders.id })
        .from(folders)
        .where(and(eq(folders.id, fid), eq(folders.userId, auth.user.id)))
        .limit(1);
      if (!owned) return apiError('文件夹不存在或无权使用', 403);
    }
    patch.folderId = fid;
  }
  if (body.album_id !== undefined) patch.albumId = body.album_id ? Number(body.album_id) : null;

  if (Object.keys(patch).length === 0) return apiError('没有需要更新的字段', 422);

  await db
    .update(images)
    .set(patch)
    .where(and(inArray(images.id, ids), eq(images.userId, auth.user.id)));
  return apiOk({ updated: ids.length });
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

  const sp = new URL(req.url).searchParams;
  const scope = sp.get('scope');
  const owner = sp.get('owner');

  let ownerId: number | null = auth.user.id;
  if (scope === 'all') {
    if (!auth.user.isAdmin) return apiError('仅管理员可管理全部图片', 403);
    ownerId = null;
  } else if (owner === 'guest') {
    if (!auth.user.isAdmin) return apiError('仅管理员可管理游客上传', 403);
    const guest = await findGuestUser();
    if (!guest) return apiError('没有可操作的图片', 404);
    ownerId = guest.id;
  }

  const rows = await db
    .select()
    .from(images)
    .where(ownerId === null ? inArray(images.id, ids) : and(eq(images.userId, ownerId), inArray(images.id, ids)));

  if (rows.length === 0) return apiError('没有可操作的图片', 404);

  const now = Date.now();

  /** 按上传者分组调整已用容量（跨用户删除时不能只扣一个人） */
  const shiftCapacity = (sign: 1 | -1) => {
    const byUser = new Map<number, number>();
    for (const r of rows) byUser.set(r.userId, (byUser.get(r.userId) ?? 0) + r.size);
    for (const [uid, bytes] of byUser) {
      db.update(users)
        .set({ capacityUsed: sql`max(0, ${users.capacityUsed} + ${sign * bytes})` })
        .where(eq(users.id, uid))
        .run();
    }
  };

  if (body.restore) {
    await db.update(images).set({ deletedAt: null }).where(inArray(images.id, rows.map((r) => r.id)));
    shiftCapacity(1);
    return apiOk({ restored: rows.length });
  }

  if (body.force) {
    const deletingIds = rows.map((r) => r.id);
    await releaseFiles(rows, deletingIds);
    await db.delete(images).where(inArray(images.id, deletingIds));
    logAction({
      userId: auth.user.id,
      action: 'image.purge',
      target: `${rows.length} 张${ownerId === null ? '（全站）' : ''}`,
      req,
    });
    return apiOk({ purged: rows.length });
  }

  await db.update(images).set({ deletedAt: now }).where(inArray(images.id, rows.map((r) => r.id)));
  shiftCapacity(-1);
  logAction({
    userId: auth.user.id,
    action: 'image.delete',
    target: `${rows.length} 张${ownerId === null ? '（全站）' : ''}`,
    req,
  });
  return apiOk({ trashed: rows.length });
}

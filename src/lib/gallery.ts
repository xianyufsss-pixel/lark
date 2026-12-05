import { and, desc, eq, gt, inArray, isNull, like, or, sql } from 'drizzle-orm';
import { db } from './db';
import { albums, images, storages, users } from './db/schema';
import { storageUrl } from './drivers';
import { imageIdsByTag } from './tags';

export type PublicPhoto = {
  id: number;
  filename: string;
  pathname: string;
  mimetype: string;
  extension: string;
  size: number;
  width: number;
  height: number;
  createdAt: number;
  url: string;
  thumb: string;
  author: { id: number; name: string } | null;
  album: { id: number; name: string } | null;
  /** 由 decorateLikes 补上，列表渲染用 */
  like_count?: number;
  liked?: boolean;
};

const now = () => Date.now();

/**
 * 广场可见性：公开、未删除、未过期，且不在「私有或加密相册」里。
 * 与兰空一致：加密相册中的图片不会出现在广场和用户主页。
 */
function publicCondition() {
  const inHiddenAlbum = sql`${images.albumId} is not null and ${images.albumId} in (
    select a.id from albums a where a.is_public = 0 or a.password != ''
  )`;
  return and(
    eq(images.status, 'active'),
    eq(images.isPublic, 1),
    eq(images.reviewStatus, 'approved'),
    isNull(images.deletedAt),
    or(isNull(images.expiresAt), gt(images.expiresAt, now())),
    sql`not (${inHiddenAlbum})`,
  );
}

function shape(row: {
  id: number;
  filename: string;
  pathname: string;
  mimetype: string;
  extension: string;
  size: number;
  width: number;
  height: number;
  createdAt: number;
  storage: typeof storages.$inferSelect | null;
  authorId: number | null;
  authorName: string | null;
  authorIsGuest: number | null;
  albumId: number | null;
  albumName: string | null;
}): PublicPhoto {
  const raw = row.storage ? storageUrl(row.storage, row.pathname) : `/i/${row.pathname}`;
  return {
    id: row.id,
    filename: row.filename,
    pathname: row.pathname,
    mimetype: row.mimetype,
    extension: row.extension,
    size: row.size,
    width: row.width,
    height: row.height,
    createdAt: row.createdAt,
    url: raw,
    thumb: `${raw}?p=thumb`,
    author: row.authorId
      ? { id: row.authorId, name: row.authorIsGuest ? '匿名访客' : row.authorName || '用户' }
      : null,
    album: row.albumId ? { id: row.albumId, name: row.albumName || '相册' } : null,
  };
}

const listSelect = {
  id: images.id,
  filename: images.filename,
  pathname: images.pathname,
  mimetype: images.mimetype,
  extension: images.extension,
  size: images.size,
  width: images.width,
  height: images.height,
  createdAt: images.createdAt,
  storage: storages,
  authorId: users.id,
  authorName: users.name,
  authorIsGuest: users.isGuest,
  albumId: albums.id,
  albumName: albums.name,
};

export type GalleryQuery = {
  page?: number;
  perPage?: number;
  q?: string;
  sort?: 'new' | 'random';
  authorId?: number;
  tag?: string;
};

export async function listPublicPhotos(query: GalleryQuery = {}) {
  const page = Math.max(1, query.page ?? 1);
  const perPage = Math.min(60, Math.max(1, query.perPage ?? 24));

  const conds = [publicCondition()];
  if (query.authorId) conds.push(eq(images.userId, query.authorId));
  if (query.tag) {
    const ids = imageIdsByTag(query.tag);
    conds.push(ids.length ? inArray(images.id, ids) : sql`0 = 1`);
  }
  if (query.q) {
    const kw = `%${query.q.trim()}%`;
    conds.push(or(like(images.filename, kw), like(users.name, kw))!);
  }

  const where = and(...conds);

  const [countRow] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .leftJoin(users, eq(users.id, images.userId))
    .leftJoin(albums, eq(albums.id, images.albumId))
    .where(where);

  const rows = await db
    .select(listSelect)
    .from(images)
    .leftJoin(users, eq(users.id, images.userId))
    .leftJoin(albums, eq(albums.id, images.albumId))
    .leftJoin(storages, eq(storages.id, images.storageId))
    .where(where)
    .orderBy(query.sort === 'random' ? sql`random()` : desc(images.createdAt))
    .limit(perPage)
    .offset((page - 1) * perPage);

  const total = Number(countRow?.c ?? 0);
  return {
    items: rows.map(shape),
    total,
    page,
    perPage,
    hasMore: page * perPage < total,
  };
}

export async function getPublicPhoto(id: number): Promise<PublicPhoto | null> {
  const [row] = await db
    .select(listSelect)
    .from(images)
    .leftJoin(users, eq(users.id, images.userId))
    .leftJoin(albums, eq(albums.id, images.albumId))
    .leftJoin(storages, eq(storages.id, images.storageId))
    .where(and(eq(images.id, id), publicCondition()))
    .limit(1);
  return row ? shape(row) : null;
}

/** 详情页的「相关图片」：同一个作者，排除当前这张 */
export async function relatedPhotos(photo: PublicPhoto, limit = 8) {
  if (!photo.author) return [];
  const result = await listPublicPhotos({ authorId: photo.author.id, perPage: limit + 1 });
  return result.items.filter((p) => p.id !== photo.id).slice(0, limit);
}

export async function galleryStats() {
  const [row] = await db
    .select({
      photos: sql<number>`count(*)`,
      authors: sql<number>`count(distinct ${images.userId})`,
      bytes: sql<number>`coalesce(sum(${images.size}), 0)`,
    })
    .from(images)
    .where(publicCondition());

  const [albumRow] = await db
    .select({ c: sql<number>`count(*)` })
    .from(albums)
    .where(and(eq(albums.isPublic, 1), eq(albums.password, '')));

  return {
    photos: Number(row?.photos ?? 0),
    authors: Number(row?.authors ?? 0),
    bytes: Number(row?.bytes ?? 0),
    albums: Number(albumRow?.c ?? 0),
  };
}

/** 用户主页：公开信息 + 图片 + 公开相册 */
export async function getPublicProfile(id: number) {
  const [user] = await db
    .select({ id: users.id, name: users.name, createdAt: users.createdAt, isGuest: users.isGuest })
    .from(users)
    .where(and(eq(users.id, id), eq(users.status, 'active')))
    .limit(1);
  if (!user) return null;

  const [stat] = await db
    .select({ c: sql<number>`count(*)`, bytes: sql<number>`coalesce(sum(${images.size}), 0)` })
    .from(images)
    .where(and(publicCondition(), eq(images.userId, id)));

  const albumRows = await db
    .select({
      id: albums.id,
      name: albums.name,
      createdAt: albums.createdAt,
      count: sql<number>`(select count(*) from images i
        where i.album_id = albums.id and i.is_public = 1 and i.deleted_at is null)`,
    })
    .from(albums)
    .where(and(eq(albums.userId, id), eq(albums.isPublic, 1), eq(albums.password, '')))
    .orderBy(desc(albums.createdAt))
    .limit(12);

  return {
    user,
    photoCount: Number(stat?.c ?? 0),
    bytes: Number(stat?.bytes ?? 0),
    albums: albumRows.map((a) => ({ ...a, count: Number(a.count ?? 0) })),
  };
}

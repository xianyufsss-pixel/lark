import { NextRequest } from 'next/server';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, images, shares } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk, requestOrigin } from '@/lib/utils';
import { hashPassword } from '@/lib/crypto';
import { newShareToken, shareState } from '@/lib/shares';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function serialize(row: typeof shares.$inferSelect, origin: string, meta?: { title?: string; thumb?: string }) {
  return {
    id: row.id,
    token: row.token,
    url: `${origin}/s/${row.token}`,
    image_id: row.imageId,
    album_id: row.albumId,
    has_password: !!row.password,
    expires_at: row.expiresAt,
    max_views: row.maxViews,
    views: row.views,
    enabled: !!row.enabled,
    state: shareState(row),
    created_at: row.createdAt,
    title: meta?.title ?? '',
    thumb: meta?.thumb ?? '',
  };
}

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const rows = await db
    .select()
    .from(shares)
    .where(eq(shares.userId, auth.user.id))
    .orderBy(desc(shares.createdAt));

  const imageIds = rows.map((r) => r.imageId).filter((v): v is number => !!v);
  const albumIds = rows.map((r) => r.albumId).filter((v): v is number => !!v);

  const imageRows = imageIds.length
    ? await db.select().from(images).where(inArray(images.id, imageIds))
    : [];
  const albumRows = albumIds.length
    ? await db.select().from(albums).where(inArray(albums.id, albumIds))
    : [];

  const imageMap = new Map(imageRows.map((i) => [i.id, i]));
  const albumMap = new Map(albumRows.map((a) => [a.id, a]));
  const origin = requestOrigin(req);

  return apiOk(
    rows.map((r) => {
      if (r.imageId) {
        const img = imageMap.get(r.imageId);
        return serialize(r, origin, {
          title: img?.filename ?? '图片已删除',
          thumb: img ? `/i/${img.pathname}?p=thumb` : '',
        });
      }
      const album = albumMap.get(r.albumId ?? 0);
      return serialize(r, origin, { title: album?.name ?? '相册已删除' });
    }),
  );
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as {
    image_id?: number;
    album_id?: number;
    password?: string;
    expires_in?: number;
    max_views?: number;
  };

  const imageId = body.image_id ? Number(body.image_id) : null;
  const albumId = body.album_id ? Number(body.album_id) : null;
  if (!imageId && !albumId) return apiError('需要指定 image_id 或 album_id', 422);
  if (imageId && albumId) return apiError('一次只能分享一张图片或一个相册', 422);

  if (imageId) {
    const [img] = await db
      .select()
      .from(images)
      .where(and(eq(images.id, imageId), eq(images.userId, auth.user.id), isNull(images.deletedAt)))
      .limit(1);
    if (!img) return apiError('图片不存在或无权分享', 404);
  }

  if (albumId) {
    const [album] = await db
      .select()
      .from(albums)
      .where(and(eq(albums.id, albumId), eq(albums.userId, auth.user.id)))
      .limit(1);
    if (!album) return apiError('相册不存在或无权分享', 404);
  }

  const password = (body.password || '').trim();
  const expiresIn = Number(body.expires_in) || 0;
  const maxViews = Number(body.max_views) || 0;

  const [row] = await db
    .insert(shares)
    .values({
      token: newShareToken(),
      userId: auth.user.id,
      imageId,
      albumId,
      password: password ? hashPassword(password) : '',
      expiresAt: expiresIn > 0 ? Date.now() + expiresIn * 1000 : null,
      maxViews: Math.max(0, maxViews),
      views: 0,
      enabled: 1,
      createdAt: Date.now(),
    })
    .returning();

  return apiOk(serialize(row, requestOrigin(req)));
}

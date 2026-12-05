import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from './db';
import { albums, images, type Album } from './db/schema';
import { getSecret } from './config';

export const ALBUM_COOKIE_TTL = 12 * 60 * 60 * 1000; // 12 小时

export function albumCookieName(albumId: number) {
  return `lark_album_${albumId}`;
}

/** 用密码哈希参与签名：改密码后旧 cookie 自动失效 */
export function albumCookieValue(album: Album) {
  return crypto
    .createHmac('sha256', getSecret())
    .update(`album:${album.id}:${album.password}`)
    .digest('hex');
}

export async function canAccessAlbum(album: Album): Promise<boolean> {
  if (!album.password) return true;
  const jar = await cookies();
  return jar.get(albumCookieName(album.id))?.value === albumCookieValue(album);
}

export async function findPublicAlbum(id: number): Promise<Album | null> {
  const [row] = await db
    .select()
    .from(albums)
    .where(and(eq(albums.id, id), eq(albums.isPublic, 1)))
    .limit(1);
  return row ?? null;
}

export async function albumImages(albumId: number) {
  return db
    .select()
    .from(images)
    .where(and(eq(images.albumId, albumId), isNull(images.deletedAt), eq(images.reviewStatus, 'approved')))
    .orderBy(images.createdAt);
}

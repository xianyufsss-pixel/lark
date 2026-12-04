import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/crypto';
import { albumCookieName, albumCookieValue, ALBUM_COOKIE_TTL, findPublicAlbum } from '@/lib/albums';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { album_id?: number; password?: string };
  const albumId = Number(body.album_id) || 0;
  if (!albumId) return apiError('缺少相册标识', 422);

  const album = await findPublicAlbum(albumId);
  if (!album) return apiError('相册不存在或未公开', 404);

  if (!album.password) return apiOk({ unlocked: true });
  if (!verifyPassword(body.password || '', album.password)) return apiError('密码不正确', 403);

  const res = NextResponse.json({ status: 'success', message: 'ok', data: { unlocked: true } });
  res.cookies.set(albumCookieName(album.id), albumCookieValue(album), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ALBUM_COOKIE_TTL / 1000,
  });
  return res;
}

import { NextRequest } from 'next/server';
import { albumImages, canAccessAlbum, findPublicAlbum } from '@/lib/albums';
import { apiError } from '@/lib/utils';
import { zipImages } from '@/lib/zip';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const album = await findPublicAlbum(Number(id));
  if (!album) return apiError('相册不存在或未公开', 404);

  if (!(await canAccessAlbum(album))) return apiError('需要密码才能下载', 403);

  const rows = await albumImages(album.id);
  if (rows.length === 0) return apiError('相册里没有图片', 404);

  return zipImages(rows, album.name || 'album');
}

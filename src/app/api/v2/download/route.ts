import { NextRequest } from 'next/server';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { getRoleGroup, groupPermissions } from '@/lib/roles';
import { apiError } from '@/lib/utils';
import { zipImages } from '@/lib/zip';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * 打包下载。
 * - album_id=1        按相册
 * - ids=1,2,3         按选中图片
 * - user_id=5         管理员导出指定用户的全部图片
 * - all=1             导出自己的全部图片
 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const perms = groupPermissions(await getRoleGroup(auth.user.roleGroupId));
  if (!perms.allow_original_download && !auth.user.isAdmin) {
    return apiError('当前角色组不允许下载原图', 403);
  }

  const sp = req.nextUrl.searchParams;
  const albumId = Number(sp.get('album_id')) || 0;
  const userId = Number(sp.get('user_id')) || 0;
  const ids = (sp.get('ids') || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  const all = sp.get('all') === '1';

  const conds = [isNull(images.deletedAt)];
  let name = 'lark-images';

  if (albumId) {
    const [album] = await db
      .select()
      .from(albums)
      .where(and(eq(albums.id, albumId), eq(albums.userId, auth.user.id)))
      .limit(1);
    if (!album) return apiError('相册不存在', 404);
    conds.push(eq(images.albumId, albumId));
    conds.push(eq(images.userId, auth.user.id));
    name = album.name;
  } else if (ids.length) {
    conds.push(inArray(images.id, ids));
    conds.push(eq(images.userId, auth.user.id));
  } else if (userId) {
    if (!auth.user.isAdmin && userId !== auth.user.id) return apiError('无权导出其他用户的图片', 403);
    conds.push(eq(images.userId, userId));
    name = `user-${userId}`;
  } else if (all) {
    conds.push(eq(images.userId, auth.user.id));
  } else {
    return apiError('请指定 album_id、ids、user_id 或 all=1', 422);
  }

  const rows = await db
    .select()
    .from(images)
    .where(and(...conds))
    .orderBy(images.createdAt);

  if (rows.length === 0) return apiError('没有可下载的图片', 404);

  return zipImages(rows, name);
}

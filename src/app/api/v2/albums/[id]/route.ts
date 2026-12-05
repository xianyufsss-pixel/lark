import { NextRequest } from 'next/server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { getRoleGroup, groupPermissions } from '@/lib/roles';
import { hashPassword } from '@/lib/crypto';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const { id } = await ctx.params;

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    is_public?: boolean;
    password?: string | null;
    cover_image_id?: number | null;
  };
  const patch: Record<string, unknown> = {};
  if (body.name?.trim()) patch.name = body.name.trim().slice(0, 60);
  if (body.is_public !== undefined) patch.isPublic = body.is_public ? 1 : 0;
  if (body.cover_image_id !== undefined) {
    const cid = body.cover_image_id ? Number(body.cover_image_id) : null;
    if (cid) {
      const [cover] = await db
        .select({ id: images.id })
        .from(images)
        .where(and(eq(images.id, cid), eq(images.userId, auth.user.id), isNull(images.deletedAt)))
        .limit(1);
      if (!cover) return apiError('封面图不存在或不属于当前用户', 422);
    }
    patch.coverImageId = cid;
  }

  if (body.password !== undefined) {
    if (body.password) {
      const perms = groupPermissions(await getRoleGroup(auth.user.roleGroupId));
      if (!perms.allow_album_password) return apiError('当前角色组不允许设置相册密码', 403);
      if (body.password.length < 4) return apiError('相册密码至少 4 位', 422);
      patch.password = hashPassword(body.password);
    } else {
      patch.password = '';
    }
  }

  if (Object.keys(patch).length === 0) return apiError('没有需要更新的字段', 422);

  const [updated] = await db
    .update(albums)
    .set(patch)
    .where(and(eq(albums.id, Number(id)), eq(albums.userId, auth.user.id)))
    .returning();

  if (!updated) return apiError('相册不存在', 404);
  return apiOk({
    id: updated.id,
    name: updated.name,
    is_public: !!updated.isPublic,
    has_password: !!updated.password,
    cover_image_id: updated.coverImageId ?? null,
  });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const { id } = await ctx.params;
  const albumId = Number(id);

  const [owned] = await db
    .select()
    .from(albums)
    .where(and(eq(albums.id, albumId), eq(albums.userId, auth.user.id)))
    .limit(1);
  if (!owned) return apiError('相册不存在', 404);

  // 相册内的图片不删除，只解除归属
  await db.update(images).set({ albumId: null }).where(eq(images.albumId, albumId));
  await db.delete(albums).where(eq(albums.id, albumId));

  return apiOk({ id: albumId, deleted: true });
}

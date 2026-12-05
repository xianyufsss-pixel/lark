import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages, users, folders } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { releaseFiles } from '@/lib/maintenance';
import { apiError, apiOk, requestOrigin } from '@/lib/utils';
import { normalizeTags, setImageTags } from '@/lib/tags';
import { serializeImage } from '@/lib/serialize';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function loadOwned(req: NextRequest, id: number) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return { error: apiError('未授权', 401) as NextResponse } as const;
  const [img] = await db.select().from(images).where(eq(images.id, id)).limit(1);
  if (!img) return { error: apiError('图片不存在', 404) as NextResponse } as const;
  if (img.userId !== auth.user.id && !auth.user.isAdmin) {
    return { error: apiError('无权操作这张图片', 403) as NextResponse } as const;
  }
  return { auth, img } as const;
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const found = await loadOwned(req, Number(id));
  if ('error' in found) return found.error;

  const body = (await req.json().catch(() => ({}))) as {
    filename?: string;
    description?: string;
    album_id?: number | null;
    folder_id?: number | null;
    is_public?: boolean;
    tags?: string | string[];
  };

  const patch: Record<string, unknown> = {};
  if (typeof body.filename === 'string' && body.filename.trim()) {
    patch.filename = body.filename.trim().slice(0, 180);
  }
  if (typeof body.description === 'string') {
    patch.description = body.description.trim().slice(0, 500);
  }
  if (body.album_id !== undefined) patch.albumId = body.album_id ? Number(body.album_id) : null;
  if (body.folder_id !== undefined) {
    const fid = body.folder_id ? Number(body.folder_id) : null;
    if (fid) {
      const [owned] = await db
        .select({ id: folders.id })
        .from(folders)
        .where(and(eq(folders.id, fid), eq(folders.userId, found.auth.user.id)))
        .limit(1);
      if (!owned) return apiError('文件夹不存在或无权使用', 403);
    }
    patch.folderId = fid;
  }
  if (body.is_public !== undefined) patch.isPublic = body.is_public ? 1 : 0;

  // 标签单独存关联表，不参与上面的 images 更新
  if (body.tags !== undefined) setImageTags(Number(id), normalizeTags(body.tags));

  if (Object.keys(patch).length === 0 && body.tags === undefined) {
    return apiError('没有需要更新的字段', 422);
  }

  const [updated] =
    Object.keys(patch).length > 0
      ? await db.update(images).set(patch).where(eq(images.id, Number(id))).returning()
      : await db.select().from(images).where(eq(images.id, Number(id))).limit(1);
  const [storage] = await db.select().from(storages).where(eq(storages.id, updated.storageId)).limit(1);

  return apiOk(serializeImage(updated, storage ?? null, requestOrigin(req)));
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const found = await loadOwned(req, Number(id));
  if ('error' in found) return found.error;
  const { img } = found;

  const force = req.nextUrl.searchParams.get('force') === '1';

  if (!force) {
    // 软删除：进回收站，容量立即释放
    await db.update(images).set({ deletedAt: Date.now() }).where(eq(images.id, img.id));
    db.update(users)
      .set({ capacityUsed: sql`max(0, ${users.capacityUsed} - ${img.size})` })
      .where(eq(users.id, img.userId))
      .run();
    return apiOk({ id: img.id, trashed: true });
  }

  await releaseFiles([img], [img.id]);
  await db.delete(images).where(eq(images.id, img.id));
  return apiOk({ id: img.id, purged: true });
}

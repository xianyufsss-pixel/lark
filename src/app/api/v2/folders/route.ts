import { NextRequest } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { folders, images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 列出当前用户的文件夹，附带每个文件夹（含子级）的图片数 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const rows = await db
    .select()
    .from(folders)
    .where(eq(folders.userId, auth.user.id))
    .orderBy(folders.sortOrder, folders.id);

  const counts = await db
    .select({ folderId: images.folderId, c: sql<number>`count(*)` })
    .from(images)
    .where(and(eq(images.userId, auth.user.id), sql`${images.deletedAt} is null`))
    .groupBy(images.folderId);
  const countMap = new Map(counts.map((r) => [r.folderId ?? 0, Number(r.c)]));

  // 未分类数量
  const uncategorized = countMap.get(0) ?? 0;

  return apiOk({
    data: rows.map((f) => ({
      id: f.id,
      name: f.name,
      parent_id: f.parentId,
      sort_order: f.sortOrder,
      image_count: countMap.get(f.id) ?? 0,
    })),
    uncategorized,
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as { name?: string; parent_id?: number | null };
  const name = String(body.name ?? '').trim().slice(0, 80);
  if (!name) return apiError('请填写文件夹名称', 422);

  const parentId = body.parent_id ? Number(body.parent_id) : null;
  if (parentId) {
    const [parent] = await db
      .select()
      .from(folders)
      .where(and(eq(folders.id, parentId), eq(folders.userId, auth.user.id)))
      .limit(1);
    if (!parent) return apiError('父文件夹不存在', 404);
  }

  const [created] = await db
    .insert(folders)
    .values({
      userId: auth.user.id,
      parentId,
      name,
      sortOrder: 0,
      createdAt: Date.now(),
    })
    .returning();

  return apiOk({ id: created.id, name: created.name, parent_id: created.parentId });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as {
    id?: number;
    name?: string;
    parent_id?: number | null;
  };
  const id = Number(body.id);
  if (!id) return apiError('缺少文件夹 id', 422);

  const [folder] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, id), eq(folders.userId, auth.user.id)))
    .limit(1);
  if (!folder) return apiError('文件夹不存在', 404);

  const patch: Record<string, unknown> = {};
  if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 80);
  if (body.parent_id !== undefined) {
    const pid = body.parent_id ? Number(body.parent_id) : null;
    if (pid === id) return apiError('文件夹不能移动到自己里面', 422);
    if (pid) {
      const [parent] = await db
        .select()
        .from(folders)
        .where(and(eq(folders.id, pid), eq(folders.userId, auth.user.id)))
        .limit(1);
      if (!parent) return apiError('父文件夹不存在', 404);
    }
    patch.parentId = pid;
  }

  if (Object.keys(patch).length === 0) return apiError('没有需要更新的字段', 422);
  await db.update(folders).set(patch).where(eq(folders.id, id));
  return apiOk({ id, updated: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少文件夹 id', 422);

  const [folder] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, id), eq(folders.userId, auth.user.id)))
    .limit(1);
  if (!folder) return apiError('文件夹不存在', 404);

  // 子文件夹一并删除；其中的图片移回未分类
  const descendants = await db
    .select({ id: folders.id })
    .from(folders)
    .where(and(eq(folders.userId, auth.user.id), sql`${folders.parentId} = ${id}`));
  const ids = [id, ...descendants.map((d) => d.id)];

  await db
    .update(images)
    .set({ folderId: null })
    .where(and(eq(images.userId, auth.user.id), sql`${images.folderId} in ${ids}`));
  for (const fid of ids) {
    await db.delete(folders).where(eq(folders.id, fid));
  }

  return apiOk({ id, deleted: true });
}

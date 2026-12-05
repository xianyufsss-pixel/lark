import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, auditLogs } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { acquireSlot } from '@/lib/limits';
import { uploadPreflight } from '@/lib/upload-preflight';
import { apiOk, apiError, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';
import { storeImage } from '@/lib/upload-core';
import { MIME_BY_EXT } from '@/lib/imaging';
import { dropChunks, mergeChunks, safeUploadId } from '@/lib/chunks';
import { storagesForRole } from '@/lib/roles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** 分片合并：把临时分片拼回整文件，再走与直传完全相同的落库流程 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权：请在请求头携带 Bearer 令牌', 401);
  const user = auth.user;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const uploadId = safeUploadId(String(body.upload_id ?? ''));
  if (!uploadId) return apiError('upload_id 格式不正确', 422);

  const filename = String(body.filename || 'image').slice(0, 180);
  const total = Number(body.total);
  const declaredSize = Number(body.size);
  if (!Number.isInteger(total) || total <= 0) return apiError('分片总数不合法', 422);

  const gate = await uploadPreflight(user);
  if (!gate.ok) return apiError(gate.message, gate.status);
  const group = gate.group;

  let merged: Buffer;
  try {
    merged = await mergeChunks(user.id, uploadId, total);
  } catch (err) {
    return apiError(err instanceof Error ? err.message : '分片合并失败', 422);
  }

  if (Number.isFinite(declaredSize) && declaredSize > 0 && merged.length !== declaredSize) {
    await dropChunks(user.id, uploadId);
    return apiError(`文件不完整：期望 ${declaredSize} 字节，实际 ${merged.length} 字节，请重新上传`);
  }

  const albumRaw = body.album_id;
  let albumId: number | null = albumRaw ? Number(albumRaw) || null : null;
  if (albumId) {
    const [owned] = await db
      .select({ id: albums.id })
      .from(albums)
      .where(and(eq(albums.id, albumId), eq(albums.userId, user.id)))
      .limit(1);
    if (!owned) albumId = null;
  }

  const requestedStorage = Number(body.storage_id) || null;
  if (requestedStorage) {
    const allowed = await storagesForRole(user.roleGroupId);
    if (!allowed.some((s) => s.id === requestedStorage)) {
      await dropChunks(user.id, uploadId);
      return apiError('所选存储策略不可用', 403);
    }
  }

  const ext = (filename.split('.').pop() || '').toLowerCase().replace('jpeg', 'jpg');
  const file = new File([new Uint8Array(merged)], filename, {
    type: MIME_BY_EXT[ext] || 'application/octet-stream',
  });

  const slot = acquireSlot(`upload:${user.id}`, group?.maxConcurrent ?? 0);
  if (!slot.ok) return apiError('同时处理的上传过多，请等上一张完成', 429);

  let result;
  try {
    result = await storeImage({
      user,
      group,
      file,
      albumId,
      storageId: Number(body.storage_id) || null,
      isPublic: body.is_public === undefined ? undefined : !!body.is_public,
      tags: String(body.tags ?? ''),
    });
  } finally {
    slot.release();
  }

  if (!result.ok) return apiError(result.message);

  await dropChunks(user.id, uploadId);

  if (!result.dedupe) {
    db.insert(auditLogs)
      .values({ userId: user.id, action: 'upload', target: `image:${result.image.id}`, createdAt: Date.now() })
      .run();
  }

  return apiOk(
    { ...serializeImage(result.image, result.storage, requestOrigin(req)), dedupe: result.dedupe },
    result.dedupe ? '文件已存在，已直接复用' : 'successful',
  );
}

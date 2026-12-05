import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, auditLogs } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { acquireSlot } from '@/lib/limits';
import { uploadPreflight } from '@/lib/upload-preflight';
import { apiOk, apiError, requestOrigin, clientIp } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';
import { storeImage } from '@/lib/upload-core';
import { storagesForRole } from '@/lib/roles';
import { triggerWebhook } from '@/lib/webhook';
import { logApiCall } from '@/lib/api-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权：请在请求头携带 Bearer 令牌', 401);
  const user = auth.user;

  const gate = await uploadPreflight(user);
  if (!gate.ok) return apiError(gate.message, gate.status);
  const group = gate.group;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError('请求体解析失败：请使用 multipart/form-data 且字段名为 file', 422);
  }

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return apiError('缺少有效文件：字段名应为 file', 422);
  }

  // 相册只能传进自己的相册，避免伪造 album_id 写入他人相册
  const albumRaw = form.get('album_id');
  let albumId: number | null = albumRaw ? Number(albumRaw) || null : null;
  if (albumId) {
    const [owned] = await db
      .select({ id: albums.id })
      .from(albums)
      .where(and(eq(albums.id, albumId), eq(albums.userId, user.id)))
      .limit(1);
    if (!owned) albumId = null;
  }

  // 动态策略上传：允许在用户所属角色组可用的存储间选择，防止越权写到他人存储
  const requestedStorage = Number(form.get('storage_id')) || null;
  if (requestedStorage) {
    const allowed = await storagesForRole(user.roleGroupId);
    if (!allowed.some((s) => s.id === requestedStorage)) {
      return apiError('所选存储策略不可用', 403);
    }
  }
  const publicRaw = form.get('is_public');
  const slot = acquireSlot(`upload:${user.id}`, group?.maxConcurrent ?? 0);
  if (!slot.ok) {
    return apiError('同时处理的上传过多，请等上一张完成', 429);
  }

  let result;
  try {
    result = await storeImage({
      user,
      group,
      file,
      albumId,
      storageId: requestedStorage,
      isPublic: publicRaw === null ? undefined : String(publicRaw) !== '0',
      tags: String(form.get('tags') ?? ''),
    });
  } finally {
    slot.release();
  }

  if (!result.ok) {
    logApiCall({ userId: user.id, tokenId: auth.tokenId, method: 'POST', path: '/api/v2/upload', status: 422, ip: clientIp(req) });
    return apiError(result.message);
  }

  if (!result.dedupe) {
    db.insert(auditLogs)
      .values({ userId: user.id, action: 'upload', target: `image:${result.image.id}`, createdAt: Date.now() })
      .run();
    triggerWebhook('image.uploaded', {
      image_id: result.image.id,
      filename: result.image.filename,
      user_id: user.id,
      url: result.image.pathname,
    });
  }

  logApiCall({ userId: user.id, tokenId: auth.tokenId, method: 'POST', path: '/api/v2/upload', status: 200, ip: clientIp(req) });
  return apiOk(
    { ...serializeImage(result.image, result.storage, requestOrigin(req)), dedupe: result.dedupe },
    result.dedupe ? '文件已存在，已直接复用' : 'successful',
  );
}

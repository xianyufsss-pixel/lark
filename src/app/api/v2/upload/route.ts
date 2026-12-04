import { NextRequest } from 'next/server';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, auditLogs, images, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { getRoleGroup } from '@/lib/roles';
import { acquireSlot, hit } from '@/lib/limits';
import { countRecentByUser } from '@/lib/audit';
import { apiOk, apiError, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';
import { storeImage } from '@/lib/upload-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权：请在请求头携带 Bearer 令牌', 401);
  const user = auth.user;

  const group = await getRoleGroup(user.roleGroupId);

  const rate = hit(`upload:${user.id}`, group?.ratePerMin ?? 60);
  if (!rate.ok) {
    return apiError(`上传过于频繁，请 ${rate.retryAfter} 秒后重试`);
  }

  if (group?.ratePerHour && group.ratePerHour > 0) {
    const used = countRecentByUser('upload', user.id, Date.now() - 3600_000);
    if (used >= group.ratePerHour) {
      return apiError(`已达到每小时上传上限（${group.ratePerHour} 张），请稍后再试`, 429);
    }
  }

  if (group?.ratePerDay && group.ratePerDay > 0) {
    const [today] = await db
      .select({ c: sql<number>`count(*)` })
      .from(images)
      .where(and(eq(images.userId, user.id), gte(images.createdAt, startOfToday())));
    if (Number(today?.c ?? 0) >= group.ratePerDay) {
      return apiError(`已达到今日上传上限（${group.ratePerDay} 张），请明天再来`);
    }
  }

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

  const requestedStorage = Number(form.get('storage_id')) || null;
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

  if (!result.ok) return apiError(result.message);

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

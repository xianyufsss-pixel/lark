import { NextRequest } from 'next/server';
import path from 'node:path';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { auditLogs, images, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { getRoleGroup, allowedExtensions, resolveStorage } from '@/lib/roles';
import { getDriver } from '@/lib/drivers';
import { probeImage, MIME_BY_EXT } from '@/lib/imaging';
import { hashBuffer } from '@/lib/crypto';
import { hit } from '@/lib/limits';
import { buildPathname, sanitizePathname, apiOk, apiError, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function cleanFilename(name: string) {
  const base = path.basename(name || 'image').replace(/[\r\n"\\]/g, '').trim();
  return base.slice(0, 180) || 'image';
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权：请在请求头携带 Bearer 令牌', 401);
  const user = auth.user;

  const group = await getRoleGroup(user.roleGroupId);

  const rate = hit(`upload:${user.id}`, group?.ratePerMin ?? 60);
  if (!rate.ok) {
    return apiError(`上传过于频繁，请 ${rate.retryAfter} 秒后重试`, 200);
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

  if (group?.maxFileSize && file.size > group.maxFileSize) {
    return apiError(`文件超过大小限制（最大 ${Math.round(group.maxFileSize / 1024 / 1024)} MB）`);
  }

  if (group?.maxCapacity && user.capacityUsed + file.size > group.maxCapacity) {
    return apiError('存储容量不足，请清理图片或联系管理员扩容');
  }

  const extInput = (file.name.split('.').pop() || '').toLowerCase().replace('jpeg', 'jpg');
  const allowed = allowedExtensions(group);
  if (extInput && !allowed.includes(extInput) && !allowed.includes(extInput === 'jpg' ? 'jpeg' : extInput)) {
    return apiError(`不允许的文件类型：${extInput}`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const md5 = hashBuffer(buffer, 'md5');
  const sha1 = hashBuffer(buffer, 'sha1');

  // 秒传：同一用户同一文件直接复用
  const [existing] = await db
    .select()
    .from(images)
    .where(and(eq(images.userId, user.id), eq(images.md5, md5), isNull(images.deletedAt)))
    .limit(1);

  if (existing) {
    const storage = (await resolveStorage(user, existing.storageId)) ?? null;
    return apiOk({ ...serializeImage(existing, storage, requestOrigin(req)), dedupe: true }, '文件已存在，已直接复用');
  }

  let probe;
  try {
    probe = await probeImage(buffer);
  } catch (err) {
    return apiError(err instanceof Error ? err.message : '图片解析失败');
  }

  const ext = probe.format === 'jpeg' ? 'jpg' : probe.format;
  const mimetype = MIME_BY_EXT[ext] || file.type || 'application/octet-stream';

  const requestedStorage = Number(form.get('storage_id')) || null;
  const storage = await resolveStorage(user, requestedStorage);
  if (!storage) return apiError('没有可用的存储策略，请联系管理员');

  const albumRaw = form.get('album_id');
  const albumId = albumRaw ? Number(albumRaw) || null : null;
  const isPublic = String(form.get('is_public') ?? '1') !== '0';

  const pathname = sanitizePathname(
    buildPathname(storage.pathTemplate, { hash: md5, ext, name: md5 }),
  );

  const driver = getDriver(storage);
  try {
    await driver.put(pathname, buffer, mimetype);
  } catch (err) {
    console.error('[upload] 写入存储失败', err);
    return apiError('写入存储失败，请检查存储配置');
  }

  const now = Date.now();
  const [inserted] = await db
    .insert(images)
    .values({
      userId: user.id,
      storageId: storage.id,
      albumId,
      filename: cleanFilename(file.name),
      pathname,
      mimetype,
      extension: ext,
      size: buffer.length,
      width: probe.width,
      height: probe.height,
      md5,
      sha1,
      isPublic: isPublic ? 1 : 0,
      status: 'active',
      createdAt: now,
    })
    .returning();

  db.update(users)
    .set({ capacityUsed: sql`${users.capacityUsed} + ${buffer.length}` })
    .where(eq(users.id, user.id))
    .run();

  db.insert(auditLogs)
    .values({ userId: user.id, action: 'upload', target: `image:${inserted.id}`, createdAt: now })
    .run();

  return apiOk(serializeImage(inserted, storage, requestOrigin(req)));
}

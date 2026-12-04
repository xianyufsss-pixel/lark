import { NextRequest } from 'next/server';
import path from 'node:path';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { auditLogs, images, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { getRoleGroup, allowedExtensions, groupPermissions, resolveStorage } from '@/lib/roles';
import { getDriver } from '@/lib/drivers';
import { probeImage, MIME_BY_EXT } from '@/lib/imaging';
import { hashBuffer } from '@/lib/crypto';
import { hit } from '@/lib/limits';
import { buildPathname, sanitizePathname, apiOk, apiError, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';
import { getSiteConfig } from '@/lib/settings';
import { applyWatermark } from '@/lib/watermark';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function cleanFilename(name: string) {
  const base = path.basename(name || 'image').replace(/[\r\n"\\]/g, '').trim();
  return base.slice(0, 180) || 'image';
}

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
  const site = await getSiteConfig();

  const rate = hit(`upload:${user.id}`, group?.ratePerMin ?? 60);
  if (!rate.ok) {
    return apiError(`上传过于频繁，请 ${rate.retryAfter} 秒后重试`);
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

  const original = Buffer.from(await file.arrayBuffer());
  const md5 = hashBuffer(original, 'md5');
  const sha1 = hashBuffer(original, 'sha1');

  // 秒传：同一用户同一文件直接复用（加水印时不复用，避免指纹与成品不一致）
  if (!site.watermark.enabled) {
    const [existing] = await db
      .select()
      .from(images)
      .where(and(eq(images.userId, user.id), eq(images.md5, md5), isNull(images.deletedAt)))
      .limit(1);

    if (existing) {
      const storage = (await resolveStorage(user, existing.storageId)) ?? null;
      return apiOk(
        { ...serializeImage(existing, storage, requestOrigin(req)), dedupe: true },
        '文件已存在，已直接复用',
      );
    }
  }

  let probe;
  try {
    probe = await probeImage(original);
  } catch (err) {
    return apiError(err instanceof Error ? err.message : '图片解析失败');
  }

  const ext = probe.format === 'jpeg' ? 'jpg' : probe.format;
  const mimetype = MIME_BY_EXT[ext] || file.type || 'application/octet-stream';

  const requestedStorage = Number(form.get('storage_id')) || null;
  const storage = await resolveStorage(user, requestedStorage);
  if (!storage) return apiError('没有可用的存储策略，请联系管理员');

  const driver = getDriver(storage);

  // 水印：失败自动退回原图，不影响上传
  let body: Buffer<ArrayBufferLike> = original;
  let width = probe.width;
  let height = probe.height;
  if (site.watermark.enabled) {
    const marked = await applyWatermark(original, site.watermark, (key) => driver.get(key), probe.format);
    if (marked) {
      body = marked.buffer;
      width = marked.width;
      height = marked.height;
    }
  }

  const albumRaw = form.get('album_id');
  const albumId = albumRaw ? Number(albumRaw) || null : null;
  const perms = groupPermissions(group);
  const isPublic = perms.allow_public ? String(form.get('is_public') ?? '1') !== '0' : false;

  // 路径用「实际写入内容」的哈希，避免同原图的不同水印版本互相覆盖
  const storedHash = body === original ? md5 : hashBuffer(body, 'md5');
  const pathname = sanitizePathname(
    buildPathname(storage.pathTemplate, { hash: storedHash, ext, name: storedHash }),
  );

  try {
    await driver.put(pathname, body, mimetype);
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
      size: body.length,
      width,
      height,
      md5,
      sha1,
      isPublic: isPublic ? 1 : 0,
      status: 'active',
      createdAt: now,
      expiresAt: group?.retentionDays ? now + group.retentionDays * 86_400_000 : null,
    })
    .returning();

  db.update(users)
    .set({ capacityUsed: sql`${users.capacityUsed} + ${body.length}` })
    .where(eq(users.id, user.id))
    .run();

  db.insert(auditLogs)
    .values({ userId: user.id, action: 'upload', target: `image:${inserted.id}`, createdAt: now })
    .run();

  return apiOk(serializeImage(inserted, storage, requestOrigin(req)));
}

import path from 'node:path';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from './db';
import { images, users, type ImageRow, type RoleGroup, type StorageRow, type User } from './db/schema';
import { allowedExtensions, groupPermissions, resolveStorage } from './roles';
import { getDriver } from './drivers';
import { probeImage, MIME_BY_EXT } from './imaging';
import { hashBuffer } from './crypto';
import { buildPathname, sanitizePathname } from './utils';
import { getSiteConfig } from './settings';
import { applyWatermark } from './watermark';
import { normalizeTags, setImageTags } from './tags';

export type UploadInput = {
  user: User;
  group: RoleGroup | null;
  file: File;
  storageId?: number | null;
  albumId?: number | null;
  /** 覆盖角色组的公开策略；不传则按角色组权限决定 */
  isPublic?: boolean;
  /** 秒传复用：游客上传应关闭，避免把别人的图片记录当成本次上传结果 */
  allowDedupe?: boolean;
  /** 逗号分隔的标签，上传时一并写入 */
  tags?: string;
};

export type UploadOutcome =
  | { ok: true; image: ImageRow; storage: StorageRow; dedupe: boolean }
  | { ok: false; message: string };

function cleanFilename(name: string) {
  const base = path.basename(name || 'image').replace(/[\r\n"\\]/g, '').trim();
  return base.slice(0, 180) || 'image';
}

/**
 * 上传主流程：校验 → 秒传 → 解析 → 水印 → 落存储 → 入库 → 计容量。
 * 鉴权、限流、验证码等「谁可以传」的问题由调用方负责。
 */
export async function storeImage(input: UploadInput): Promise<UploadOutcome> {
  const { user, group, file } = input;
  const site = await getSiteConfig();

  if (!file || file.size === 0) return { ok: false, message: '缺少有效文件：字段名应为 file' };

  if (group?.maxFileSize && file.size > group.maxFileSize) {
    return {
      ok: false,
      message: `文件超过大小限制（最大 ${Math.round(group.maxFileSize / 1024 / 1024)} MB）`,
    };
  }

  if (group?.maxCapacity && user.capacityUsed + file.size > group.maxCapacity) {
    return { ok: false, message: '存储容量不足，请清理图片或联系管理员扩容' };
  }

  const extInput = (file.name.split('.').pop() || '').toLowerCase().replace('jpeg', 'jpg');
  const allowed = allowedExtensions(group);
  if (extInput && !allowed.includes(extInput) && !allowed.includes(extInput === 'jpg' ? 'jpeg' : extInput)) {
    return { ok: false, message: `不允许的文件类型：${extInput}` };
  }

  const original = Buffer.from(await file.arrayBuffer());
  const md5 = hashBuffer(original, 'md5');
  const sha1 = hashBuffer(original, 'sha1');

  // 秒传：同一用户同一文件直接复用（加水印时不复用，避免指纹与成品不一致）
  if (input.allowDedupe !== false && !site.watermark.enabled) {
    const [existing] = await db
      .select()
      .from(images)
      .where(and(eq(images.userId, user.id), eq(images.md5, md5), isNull(images.deletedAt)))
      .limit(1);

    if (existing) {
      const storage = (await resolveStorage(user, existing.storageId)) ?? null;
      if (storage) {
        if (input.tags) setImageTags(existing.id, normalizeTags(input.tags));
        return { ok: true, image: existing, storage, dedupe: true };
      }
    }
  }

  let probe;
  try {
    probe = await probeImage(original);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : '图片解析失败' };
  }

  // 角色组可以限制尺寸，避免超小图标或超大长图占用存储
  if (group) {
    const { width: w, height: h } = probe;
    if (group.minWidth > 0 && w < group.minWidth) {
      return { ok: false, message: `图片宽度不能小于 ${group.minWidth}px（当前 ${w}px）` };
    }
    if (group.maxWidth > 0 && w > group.maxWidth) {
      return { ok: false, message: `图片宽度不能超过 ${group.maxWidth}px（当前 ${w}px）` };
    }
    if (group.minHeight > 0 && h < group.minHeight) {
      return { ok: false, message: `图片高度不能小于 ${group.minHeight}px（当前 ${h}px）` };
    }
    if (group.maxHeight > 0 && h > group.maxHeight) {
      return { ok: false, message: `图片高度不能超过 ${group.maxHeight}px（当前 ${h}px）` };
    }
  }

  const ext = probe.format === 'jpeg' ? 'jpg' : probe.format;
  const mimetype = MIME_BY_EXT[ext] || file.type || 'application/octet-stream';

  const storage = await resolveStorage(user, input.storageId ?? null);
  if (!storage) return { ok: false, message: '没有可用的存储策略，请联系管理员' };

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

  const perms = groupPermissions(group);
  const isPublic = input.isPublic !== undefined ? input.isPublic : perms.allow_public;

  // 路径用「实际写入内容」的哈希，避免同原图的不同水印版本互相覆盖
  const storedHash = body === original ? md5 : hashBuffer(body, 'md5');
  const pathname = sanitizePathname(
    buildPathname(storage.pathTemplate, { hash: storedHash, ext, name: storedHash }),
  );

  try {
    await driver.put(pathname, body, mimetype);
  } catch (err) {
    console.error('[upload] 写入存储失败', err);
    return { ok: false, message: '写入存储失败，请检查存储配置' };
  }

  const now = Date.now();
  const [inserted] = await db
    .insert(images)
    .values({
      userId: user.id,
      storageId: storage.id,
      albumId: input.albumId ?? null,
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

  if (input.tags) setImageTags(inserted.id, normalizeTags(input.tags));

  return { ok: true, image: inserted, storage, dedupe: false };
}

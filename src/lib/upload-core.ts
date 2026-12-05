import path from 'node:path';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from './db';
import { images, users, type ImageRow, type RoleGroup, type StorageRow, type User } from './db/schema';
import { allowedExtensions, groupPermissions, resolveStorage } from './roles';
import { getDriver } from './drivers';
import { probeImage, optimizeImage, MIME_BY_EXT } from './imaging';
import { hashBuffer } from './crypto';
import { buildPathname, sanitizePathname } from './utils';
import { getSiteConfig } from './settings';
import { applyWatermark } from './watermark';
import { normalizeTags, setImageTags } from './tags';
import { getEffectiveCapacity } from './queries';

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

  const effectiveMax = await getEffectiveCapacity(user.id, group?.maxCapacity ?? 0);
  if (effectiveMax > 0 && user.capacityUsed + file.size > effectiveMax) {
    return { ok: false, message: '存储容量不足，请清理图片或升级套餐扩容' };
  }

  const extInput = (file.name.split('.').pop() || '').toLowerCase().replace('jpeg', 'jpg');
  const allowed = allowedExtensions(group);
  if (extInput && !allowed.includes(extInput) && !allowed.includes(extInput === 'jpg' ? 'jpeg' : extInput)) {
    return { ok: false, message: `不允许的文件类型：${extInput}` };
  }

  const original = Buffer.from(await file.arrayBuffer());
  const md5 = hashBuffer(original, 'md5');
  const sha1 = hashBuffer(original, 'sha1');

  // 处理管线签名：质量/长边/格式/EXIF/水印任一变化，旧文件都不能复用
  const pipelineSig = [
    `q${group?.compressQuality ?? 0}`,
    `e${group?.maxEdge ?? 0}`,
    group?.convertWebp ? 'webp' : 'orig',
    group?.stripExif ? 'exif0' : 'exif1',
    site.watermark.enabled
      ? `wm${site.watermark.position}${site.watermark.opacity}${site.watermark.offsetX}${site.watermark.offsetY}${site.watermark.rotate}${site.watermark.tileGap}`
      : 'nowm',
  ].join('|');

  // 秒传：同一用户同一文件、且处理管线一致时才复用
  if (input.allowDedupe !== false && !site.watermark.enabled) {
    const [existing] = await db
      .select()
      .from(images)
      .where(
        and(
          eq(images.userId, user.id),
          eq(images.md5, md5),
          eq(images.pipeline, pipelineSig),
          isNull(images.deletedAt),
        ),
      )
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

  const storage = await resolveStorage(user, input.storageId ?? null);
  if (!storage) return { ok: false, message: '没有可用的存储策略，请联系管理员' };

  const driver = getDriver(storage);

  // 水印先做，重编码后做：一次编码同时完成缩放、压缩与去 EXIF
  let staged: Buffer = original;
  let stageW = probe.width;
  let stageH = probe.height;
  if (site.watermark.enabled) {
    const marked = await applyWatermark(original, site.watermark, (key) => driver.get(key), probe.format);
    if (marked) {
      staged = marked.buffer;
      stageW = marked.width;
      stageH = marked.height;
    }
  }

  // 角色组策略：质量、长边、转 WebP、清 EXIF。全关时原样落盘
  const optimized = await optimizeImage(
    staged,
    { width: stageW, height: stageH, format: probe.format, size: staged.length },
    {
      quality: group?.compressQuality ?? 0,
      maxEdge: group?.maxEdge ?? 0,
      toWebp: !!group?.convertWebp,
      stripExif: !!group?.stripExif,
    },
  );
  const body: Buffer = optimized.buffer;
  const ext = optimized.ext;
  const mimetype = optimized.mimetype || file.type || 'application/octet-stream';
  const width = optimized.width;
  const height = optimized.height;

  // 同步审核：sync/strict 模式在写存储前拦截，命中违规直接 HTTP 拒绝，不落文件、不计容量
  let preModeration: { label: string; status: string } | null = null;
  try {
    const mod = await import('./moderation');
    if (await mod.isModerationEnabled()) {
      const mode = await mod.getModerationMode();
      if (mode !== 'async') {
        const result = await mod.moderateImage(body, file.name);
        const reject = mod.syncRejectReason(result, mode);
        if (reject) return { ok: false, message: reject };
        // 审核已做，复用结果；review 保持待审，pass 通过
        preModeration = {
          label: result.label,
          status: result.label === 'pass' ? 'approved' : 'pending',
        };
      }
    }
  } catch (err) {
    // 同步模式下审核服务异常：fail-open（转待审），保证可用性；strict 由 syncRejectReason 之外单独判定
  }

  const perms = groupPermissions(group);
  const needReview = !!group?.needReview;
  // 待审图片先不公开，审核通过后由管理员放行
  const isPublic = needReview
    ? 0
    : input.isPublic !== undefined
      ? input.isPublic
      : perms.allow_public;

  // 路径用「实际写入内容」的哈希，避免同原图的不同处理版本互相覆盖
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

  // 感知特征：dHash + 主色调，供相似图检索与智能标签使用（失败不影响上传）
  let dhash = '';
  let dominant = '';
  let exifJson = '';
  try {
    const { computeDhash, dominantColor } = await import('./perceptual');
    const { extractExif } = await import('./exif');
    dhash = await computeDhash(body);
    dominant = (await dominantColor(body)).hex;
    const exif = await extractExif(original);
    if (Object.keys(exif).length) exifJson = JSON.stringify(exif);
  } catch {
    /* ignore */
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
      reviewStatus: preModeration
        ? (isPublic ? preModeration.status : 'pending')
        : group?.needReview
          ? 'pending'
          : 'approved',
      originalSize: original.length,
      pipeline: pipelineSig,
      dhash,
      dominantColor: dominant,
      exif: exifJson,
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

  // 内容审核：同步模式已在写存储前完成（复用 preModeration）；异步模式在此送审并落库
  try {
    const mod = await import('./moderation');
    if (preModeration) {
      inserted.reviewStatus = preModeration.status;
      // 同步模式的违规/疑似记录也写入违规台账
      if (preModeration.label !== 'pass') {
        mod.applyModerationResult(inserted.id, {
          label: preModeration.label as 'review' | 'block',
          score: 0,
          provider: 'sync',
          detail: '同步审核',
        });
        inserted.reviewStatus = preModeration.status;
      }
    } else if (await mod.isModerationEnabled()) {
      const result = await mod.moderateImage(body, file.name);
      const status = mod.applyModerationResult(inserted.id, result);
      inserted.reviewStatus = status;
    }
  } catch {
    /* 审核异常不影响上传 */
  }

  return { ok: true, image: inserted, storage, dedupe: false };
}

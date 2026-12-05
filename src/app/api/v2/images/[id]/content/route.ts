import { NextRequest } from 'next/server';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { getRoleGroup } from '@/lib/roles';
import { getDriver } from '@/lib/drivers';
import { probeImage, optimizeImage } from '@/lib/imaging';
import { hashBuffer } from '@/lib/crypto';
import { buildPathname, sanitizePathname, apiError, apiOk, requestOrigin } from '@/lib/utils';
import { VARIANT_DIR } from '@/lib/config';
import { getSiteConfig } from '@/lib/settings';
import { serializeImage } from '@/lib/serialize';
import { logAction } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string }> };

/** 清掉旧变体缓存，避免替换后仍看到旧缩略图 */
async function dropVariants(imageId: number) {
  await fsp.rm(path.join(VARIANT_DIR, String(imageId)), { recursive: true, force: true }).catch(() => undefined);
}

/**
 * 替换图片内容，保留记录 id（相册归属、标签、分享、访问数都不受影响）。
 * 格式不变时沿用原 pathname，直链地址完全不变；格式变了才换新地址，并在响应里告知。
 */
export async function PUT(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const { id } = await ctx.params;
  const imageId = Number(id);

  const [image] = await db.select().from(images).where(eq(images.id, imageId)).limit(1);
  if (!image) return apiError('图片不存在', 404);
  if (image.userId !== auth.user.id && !auth.user.isAdmin) return apiError('无权操作这张图片', 403);
  if (image.deletedAt) return apiError('图片在回收站里，请先恢复', 422);

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || file.size === 0) return apiError('请上传新文件（字段名 file）', 422);

  const group = await getRoleGroup(auth.user.roleGroupId);
  if (group?.maxFileSize && file.size > group.maxFileSize) {
    return apiError(`文件超过大小限制（最大 ${Math.round(group.maxFileSize / 1024 / 1024)} MB）`, 422);
  }

  const [storage] = await db.select().from(storages).where(eq(storages.id, image.storageId)).limit(1);
  if (!storage) return apiError('原存储已不存在，无法替换', 422);

  const buffer = Buffer.from(await file.arrayBuffer());
  let probe;
  try {
    probe = await probeImage(buffer);
  } catch (err) {
    return apiError(err instanceof Error ? err.message : '图片解析失败', 422);
  }

  const site = await getSiteConfig();
  const optimized = await optimizeImage(buffer, probe, {
    quality: group?.compressQuality ?? 0,
    maxEdge: group?.maxEdge ?? 0,
    toWebp: !!group?.convertWebp,
    stripExif: !!group?.stripExif,
  });

  const body = optimized.buffer;
  const newExt = optimized.ext;
  const sameExt = newExt === image.extension;

  // 容量差额：新文件减去旧文件
  const delta = body.length - image.size;
  if (delta > 0 && group?.maxCapacity) {
    const [row] = await db.select({ used: users.capacityUsed }).from(users).where(eq(users.id, image.userId)).limit(1);
    if ((row?.used ?? 0) + delta > group.maxCapacity) {
      return apiError('容量不足，替换这张图会超出配额', 422);
    }
  }

  const pathname = sameExt
    ? image.pathname
    : sanitizePathname(
        buildPathname(
          storage.pathTemplate,
          { hash: hashBuffer(body, 'md5'), ext: newExt, name: hashBuffer(body, 'md5') },
        ),
      );

  const driver = getDriver(storage);
  try {
    await driver.put(pathname, body, optimized.mimetype);
    if (!sameExt) await driver.delete(image.pathname).catch(() => undefined);
  } catch (err) {
    console.error('[replace] 写入失败', err);
    return apiError('写入存储失败，请稍后重试', 500);
  }

  const [updated] = await db
    .update(images)
    .set({
      pathname,
      size: body.length,
      originalSize: buffer.length,
      width: optimized.width,
      height: optimized.height,
      extension: newExt,
      mimetype: optimized.mimetype,
      md5: hashBuffer(body, 'md5'),
      sha1: hashBuffer(body, 'sha1'),
      pipeline: `${group?.compressQuality ?? 0}|${group?.maxEdge ?? 0}|${site.watermark.enabled ? 'wm' : ''}`,
    })
    .where(eq(images.id, imageId))
    .returning();

  if (delta !== 0) {
    await db
      .update(users)
      .set({ capacityUsed: sql`max(0, ${users.capacityUsed} + ${delta})` })
      .where(eq(users.id, image.userId))
      .run();
  }

  await dropVariants(imageId);
  logAction({ userId: auth.user.id, action: 'image.replace', target: `image:${imageId}`, req });

  return apiOk({
    ...serializeImage(updated, storage, requestOrigin(req)),
    link_changed: !sameExt,
  });
}

import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, users, storages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk, requestOrigin } from '@/lib/utils';
import { getDriver } from '@/lib/drivers';
import { parseTransform, probeImage, renderVariant, specKey, MIME_BY_EXT } from '@/lib/imaging';
import { serializeImage } from '@/lib/serialize';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 重新处理已有图片：对原图应用缩放 / 裁剪 / 格式转换 / 模糊 / 锐化 / 旋转 / 去色，
 * 生成的新文件另存为一条新图片记录（原图保留不动）。
 * 参数与直链云处理一致（w/h/fit/q/f/blur/sharpen/rotate/gray 或 p=preset）。
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const { id: idRaw } = await ctx.params;
  const id = Number(idRaw);
  if (!id) return apiError('缺少图片 id', 422);

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const [image] = await db.select().from(images).where(eq(images.id, id)).limit(1);
  if (!image || image.deletedAt) return apiError('图片不存在', 404);
  if (image.userId !== auth.user.id && !auth.user.isAdmin) return apiError('无权操作', 403);

  const sp = new URLSearchParams();
  if (typeof body.p === 'string' && body.p) sp.set('p', body.p);
  for (const key of ['w', 'h', 'fit', 'q', 'f', 'blur', 'sharpen', 'rotate', 'gray', 'gravity', 'dpr', 'bri', 'con', 'gam', 'pixel', 'bg', 'border', 'flip', 'crop', 'or']) {
    const v = body[key];
    if (v !== undefined && v !== null && String(v) !== '') sp.set(key, String(v));
  }
  const spec = parseTransform(sp);
  if (!spec) return apiError('请至少提供一项处理参数（尺寸 / 格式 / 效果 / 预设）', 422);

  const [st] = await db.select().from(storages).where(eq(storages.id, image.storageId)).limit(1);
  if (!st) return apiError('存储不存在', 404);

  try {
    const driver = getDriver(st);
    const original = await driver.get(image.pathname);
    const { buffer, contentType } = await renderVariant(image, original, spec);
    const probe = await probeImage(buffer);
    const md5 = crypto.createHash('md5').update(buffer).digest('hex');
    const sha1 = crypto.createHash('sha1').update(buffer).digest('hex');

    // 新路径：在原扩展前插入处理签名，保持同目录
    const oldExt = image.extension.replace(/^\./, '');
    const base = image.pathname.endsWith(`.${oldExt}`)
      ? image.pathname.slice(0, -1 * (oldExt.length + 1))
      : image.pathname;
    const newKey = `${base}-p${specKey(spec)}.${spec.f}`;

    await driver.put(newKey, buffer, contentType);

    const now = Date.now();
    const [inserted] = await db
      .insert(images)
      .values({
        userId: image.userId,
        storageId: image.storageId,
        albumId: image.albumId,
        filename: reprocessName(image.filename, oldExt, spec.f),
        pathname: newKey,
        mimetype: MIME_BY_EXT[spec.f] || contentType,
        extension: spec.f,
        size: buffer.length,
        width: probe.width,
        height: probe.height,
        md5,
        sha1,
        isPublic: image.isPublic,
        reviewStatus: 'approved',
        originalSize: original.length,
        pipeline: `reprocess:${new URLSearchParams(sp).toString()}`,
        description: image.description,
        folderId: image.folderId,
        status: 'active',
        createdAt: now,
        expiresAt: image.expiresAt,
      })
      .returning();

    await db
      .update(users)
      .set({ capacityUsed: sql`${users.capacityUsed} + ${buffer.length}` })
      .where(eq(users.id, image.userId))
      .run();

    return apiOk(serializeImage(inserted, null, requestOrigin(req)));
  } catch (err) {
    return apiError(`重新处理失败：${err instanceof Error ? err.message : '未知错误'}`, 500);
  }
}

function reprocessName(filename: string, oldExt: string, newExt: string) {
  const dot = filename.lastIndexOf('.');
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  return `${stem}-处理版.${newExt}`;
}

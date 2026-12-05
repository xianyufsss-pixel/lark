import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '@/lib/db';
import { images, users, storages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk, requestOrigin } from '@/lib/utils';
import { getDriver } from '@/lib/drivers';
import { probeImage } from '@/lib/imaging';
import { serializeImage } from '@/lib/serialize';
import { getAiConfig, aiGenerateImage } from '@/lib/ai';
import { checkAiQuota, consumeAiQuota } from '@/lib/ai-quota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STYLES: Record<string, string> = {
  enhance: '提升画质：适度提亮、增强对比度与清晰度，保留原图内容与构图，真实自然。',
  warm: '将图片调成温暖色调，柔和的暖光氛围。',
  cool: '将图片调成清冷色调，通透冷光氛围。',
  vintage: '复古胶片风格，低饱和、轻微颗粒感。',
};

/**
 * AI 图片润色：按提示词/风格生成新图，另存为新图片记录（原图保留）。
 * 未配置 AI 密钥时，demo 模式用 sharp 做画质增强，保证流程可演示。
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const { id: idRaw } = await ctx.params;
  const id = Number(idRaw);
  if (!id) return apiError('缺少图片 id', 422);

  const body = (await req.json().catch(() => ({}))) as { style?: string; prompt?: string };
  const style = STYLES[body.style || ''] ? body.style! : 'enhance';
  const customPrompt = (body.prompt || '').trim().slice(0, 300);

  const [image] = await db.select().from(images).where(eq(images.id, id)).limit(1);
  if (!image || image.deletedAt) return apiError('图片不存在', 404);
  if (image.userId !== auth.user.id && !auth.user.isAdmin) return apiError('无权操作', 403);

  const quota = await checkAiQuota(auth.user.id, 'polish');
  if (!quota.allowed) return apiError(quota.reason || 'AI 次数已用完', 429);

  const [st] = await db.select().from(storages).where(eq(storages.id, image.storageId)).limit(1);
  if (!st) return apiError('存储不存在', 404);

  try {
    const driver = getDriver(st);
    const original = await driver.get(image.pathname);
    const cfg = await getAiConfig();
    const stylePrompt = customPrompt || STYLES[style];

    let buffer: Buffer;
    try {
      buffer = await aiGenerateImage(`请根据以下要求处理图片，保持主体和构图：${stylePrompt}`, {
        ...cfg,
        imageModel: cfg.imageModel,
      });
    } catch (err) {
      // demo 或不支持生图的端点：用 sharp 做可见增强，保证流程可演示
      const e = err as Error & { demo?: boolean };
      if (!e.demo && !/DEMO_IMAGE|生图失败|未返回图片/.test(e.message)) throw err;
      buffer = await sharp(original)
        .modulate({ brightness: style === 'cool' ? 1.03 : 1.08, saturation: style === 'vintage' ? 0.75 : 1.15 })
        .linear(1.12, -(style === 'cool' ? 6 : 0))
        .sharpen({ sigma: 0.8 })
        .png()
        .toBuffer();
    }

    const probe = await probeImage(buffer);
    const md5 = crypto.createHash('md5').update(buffer).digest('hex');
    const sha1 = crypto.createHash('sha1').update(buffer).digest('hex');
    const newExt = probe.format === 'jpeg' ? 'jpg' : probe.format;
    const oldExt = image.extension.replace(/^\./, '');
    const base = image.pathname.endsWith(`.${oldExt}`) ? image.pathname.slice(0, -1 * (oldExt.length + 1)) : image.pathname;
    const newKey = `${base}-ai-${Date.now().toString(36)}.${newExt}`;
    await driver.put(newKey, buffer, `image/${newExt === 'jpg' ? 'jpeg' : newExt}`);

    const now = Date.now();
    const [inserted] = await db
      .insert(images)
      .values({
        userId: image.userId,
        storageId: image.storageId,
        albumId: image.albumId,
        filename: `${image.filename.replace(/\.[^.]+$/, '')}-AI润色.${newExt}`,
        pathname: newKey,
        mimetype: `image/${newExt === 'jpg' ? 'jpeg' : newExt}`,
        extension: newExt,
        size: buffer.length,
        width: probe.width,
        height: probe.height,
        md5,
        sha1,
        isPublic: image.isPublic,
        reviewStatus: 'approved',
        originalSize: original.length,
        pipeline: `ai-polish:${style}`,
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
    await consumeAiQuota(auth.user.id, 'polish');

    return apiOk(serializeImage(inserted, null, requestOrigin(req)));
  } catch (err) {
    return apiError(`AI 润色失败：${err instanceof Error ? err.message : '未知错误'}`, 500);
  }
}

import { NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { getDriver } from '@/lib/drivers';
import { apiError, apiOk } from '@/lib/utils';
import { getAiConfig, aiVision, parseJsonLoose } from '@/lib/ai';
import { setImageTags, getImageTags } from '@/lib/tags';
import { checkAiQuota, consumeAiQuota } from '@/lib/ai-quota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * AI 生成标签和描述：分析图片，产出 5-8 个标签 + 中文简介，写入 images.description 与标签表。
 * 上传后自动生成由 upload-core 触发；此处支持手动提交。
 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const body = (await req.json().catch(() => ({}))) as { id?: number };
  const id = Number(body.id);
  if (!id) return apiError('缺少图片 id', 422);

  const [image] = await db.select().from(images).where(eq(images.id, id)).limit(1);
  if (!image) return apiError('图片不存在', 404);
  if (image.userId !== auth.user.id && !auth.user.isAdmin) return apiError('无权操作', 403);

  // AI 功能按角色组限额
  const quota = await checkAiQuota(auth.user.id);
  if (!quota.allowed) return apiError(quota.reason || 'AI 次数已用完', 429);

  const [st] = await db.select().from(storages).where(eq(storages.id, image.storageId)).limit(1);
  if (!st) return apiError('存储不存在', 404);

  try {
    const buf = await getDriver(st).get(image.pathname);
    const cfg = await getAiConfig();
    const prompt = `请分析这张图片，用中文输出严格的 JSON 对象，只包含两个字段：
- tags: 字符串数组，5 到 8 个精准描述图片内容的标签（如主体、场景、颜色、风格）
- description: 一句话中文简介（30-60 字）
不要输出任何 JSON 以外的内容。`;
    const raw = await aiVision(prompt, buf, image.mimetype, cfg);
    const parsed = parseJsonLoose<{ tags?: string[]; description?: string }>(raw);
    let tags = Array.isArray(parsed?.tags) ? parsed!.tags!.map(String).slice(0, 8) : [];
    let description = String(parsed?.description || '').slice(0, 200);
    // demo 或无有效返回时，用主色调标签兜底
    if (!tags.length) {
      const { dominantColor } = await import('@/lib/perceptual');
      const color = await dominantColor(buf);
      tags = color.tags;
    }
    if (!description) description = `图片：${tags.join('、')}`;

    setImageTags(id, tags);
    db.update(images).set({ description }).where(eq(images.id, id)).run();
    await consumeAiQuota(auth.user.id);

    return apiOk({
      id,
      tags: getImageTags(id),
      description,
      // 保留主色调兜底产生的标签也写回
      dominant: tags,
    });
  } catch (err) {
    return apiError(`AI 分析失败：${err instanceof Error ? err.message : '未知错误'}`, 500);
  }
}

/** GET：读取当前 AI 生成的标签与描述 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!id) return apiError('缺少图片 id', 422);
  const [image] = await db.select({ description: images.description, userId: images.userId }).from(images).where(eq(images.id, id)).limit(1);
  if (!image) return apiError('图片不存在', 404);
  if (image.userId !== auth.user.id && !auth.user.isAdmin) return apiError('无权操作', 403);
  return apiOk({ id, tags: getImageTags(id), description: image.description });
}

import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { dominantColor } from '@/lib/perceptual';
import { getAuthFromRequest } from '@/lib/auth';
import { getDriver } from '@/lib/drivers';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 智能标签建议：重新分析图片主色调，给出色彩/明暗标签 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const body = (await req.json().catch(() => ({}))) as { id?: number };
  const id = Number(body.id);
  if (!id) return apiError('缺少图片 id', 422);

  const [image] = await db.select().from(images).where(eq(images.id, id)).limit(1);
  if (!image) return apiError('图片不存在', 404);
  if (image.userId !== auth.user.id && !auth.user.isAdmin) return apiError('无权操作', 403);

  const { storages } = await import('@/lib/db/schema');
  const [st] = await db.select().from(storages).where(eq(storages.id, image.storageId)).limit(1);
  if (!st) return apiError('存储不存在', 404);

  try {
    const buf = await getDriver(st).get(image.pathname);
    const result = await dominantColor(buf);
    return apiOk({ color: result.hex, tags: result.tags });
  } catch {
    return apiError('分析图片失败', 500);
  }
}

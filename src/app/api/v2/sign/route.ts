import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk, requestOrigin } from '@/lib/utils';
import { storageUrl } from '@/lib/drivers';
import { signedQuery } from '@/lib/signing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 为图片生成带过期时间的签名地址，开启防盗链后仍可外链 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as { image_id?: number; ttl?: number };
  const id = Number(body.image_id);
  if (!id) return apiError('缺少图片 id', 422);

  const [image] = await db
    .select()
    .from(images)
    .where(and(eq(images.id, id), eq(images.userId, auth.user.id)))
    .limit(1);
  if (!image) return apiError('图片不存在', 404);

  const [storage] = await db.select().from(storages).where(eq(storages.id, image.storageId)).limit(1);
  if (!storage) return apiError('存储不存在', 404);

  // 对象存储的图片直连云端域名，本站签名参数对其无效
  if (storage.driver !== 'local') {
    return apiError('签名直链仅适用于本地存储。对象存储请使用云厂商的私有读签名或 Referer 防盗链');
  }

  const ttl = Math.min(30 * 24 * 3600, Math.max(60, Number(body.ttl) || 3600));
  const { e, s } = signedQuery(image.pathname, ttl);
  const raw = storageUrl(storage, image.pathname);
  const url = raw.startsWith('/') ? `${requestOrigin(req)}${raw}` : raw;

  return apiOk({
    url: `${url}?e=${e}&s=${s}`,
    expires_at: e * 1000,
    ttl,
  });
}

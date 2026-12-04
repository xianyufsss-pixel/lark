import { NextRequest } from 'next/server';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { apiError, apiOk } from '@/lib/utils';
import { toggleLike } from '@/lib/social';
import { hit } from '@/lib/limits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const imageId = Number(id);
  if (!Number.isFinite(imageId)) return apiError('图片不存在', 404);

  const gate = hit(`like:${imageId}`, 30);
  if (!gate.ok) return apiError('操作过于频繁', 429);

  const [photo] = await db
    .select({ id: images.id })
    .from(images)
    .where(and(eq(images.id, imageId), eq(images.isPublic, 1), isNull(images.deletedAt)))
    .limit(1);
  if (!photo) return apiError('图片不存在或不可见', 404);

  const result = await toggleLike(req, imageId);
  return apiOk(result);
}

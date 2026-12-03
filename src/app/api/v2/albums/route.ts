import { NextRequest } from 'next/server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { loadAlbums } from '@/lib/queries';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const data = await loadAlbums(auth.user.id);

  const [total] = await db
    .select({ count: sql<number>`count(*)` })
    .from(images)
    .where(and(eq(images.userId, auth.user.id), isNull(images.deletedAt)));

  return apiOk({ data, total_images: Number(total?.count ?? 0) });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as { name?: string; is_public?: boolean };
  const name = body.name?.trim();
  if (!name) return apiError('请输入相册名称', 422);

  const [created] = await db
    .insert(albums)
    .values({
      userId: auth.user.id,
      name: name.slice(0, 60),
      isPublic: body.is_public ? 1 : 0,
      createdAt: Date.now(),
    })
    .returning();

  return apiOk({ id: created.id, name: created.name, is_public: !!created.isPublic, image_count: 0 });
}

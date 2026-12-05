import { NextRequest } from 'next/server';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { hammingDistance } from '@/lib/perceptual';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** 以图搜图：基于 dHash 汉明距离找相似图 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const id = Number((await ctx.params).id);
  const [target] = await db.select().from(images).where(eq(images.id, id)).limit(1);
  if (!target) return apiError('图片不存在', 404);
  if (!target.dhash) return apiOk({ data: [], message: '这张图片尚未生成感知指纹' });

  // 候选：同用户、未删除、有指纹
  const candidates = await db
    .select({ id: images.id, filename: images.filename, pathname: images.pathname, dhash: images.dhash })
    .from(images)
    .where(and(eq(images.userId, target.userId), isNull(images.deletedAt), ne(images.id, id)))
    .limit(2000);

  const scored = candidates
    .filter((c) => c.dhash)
    .map((c) => ({ ...c, distance: hammingDistance(target.dhash, c.dhash) }))
    .filter((c) => c.distance <= 12)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 20)
    .map((c) => ({
      id: c.id,
      filename: c.filename,
      url: `/i/${c.pathname}`,
      similarity: Math.round((1 - c.distance / 64) * 100),
    }));

  return apiOk({ data: scored });
}

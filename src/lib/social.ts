import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from './db';
import { likes, reports } from './db/schema';
import { clientIp } from './utils';
import { getAuthFromRequest } from './auth';

type Req = Request;

/** 登录用户用 u:id，未登录按 IP；保证同一人只算一次 */
export async function voterKey(req: Req) {
  const auth = await getAuthFromRequest(req as never);
  if (auth) return `u:${auth.user.id}`;
  return `ip:${clientIp(req)}`;
}

export async function toggleLike(req: Req, imageId: number) {
  const voter = await voterKey(req);
  const [existing] = await db
    .select({ id: likes.id })
    .from(likes)
    .where(and(eq(likes.imageId, imageId), eq(likes.voter, voter)))
    .limit(1);

  if (existing) {
    db.delete(likes).where(eq(likes.id, existing.id)).run();
  } else {
    db.insert(likes).values({ imageId, voter, createdAt: Date.now() }).run();
  }

  const [row] = await db
    .select({ c: sql<number>`count(*)` })
    .from(likes)
    .where(eq(likes.imageId, imageId));

  return { liked: !existing, count: Number(row?.c ?? 0) };
}

/** 批量取点赞数，供列表渲染 */
export async function likeCounts(imageIds: number[]) {
  if (imageIds.length === 0) return new Map<number, number>();
  const rows = await db
    .select({ imageId: likes.imageId, c: sql<number>`count(*)` })
    .from(likes)
    .where(inArray(likes.imageId, imageIds))
    .groupBy(likes.imageId);
  return new Map(rows.map((r) => [r.imageId, Number(r.c)]));
}

/** 当前访问者点过赞的图片集合 */
export async function likedSet(req: Req, imageIds: number[]) {
  if (imageIds.length === 0) return new Set<number>();
  const voter = await voterKey(req);
  const rows = await db
    .select({ imageId: likes.imageId })
    .from(likes)
    .where(and(eq(likes.voter, voter), inArray(likes.imageId, imageIds)));
  return new Set(rows.map((r) => r.imageId));
}

export function createReport(input: { imageId: number; reason: string; detail: string; ip: string }) {
  db.insert(reports)
    .values({
      imageId: input.imageId,
      reason: input.reason,
      detail: input.detail.slice(0, 500),
      ip: input.ip,
      status: 'pending',
      createdAt: Date.now(),
    })
    .run();
}

/** 服务端渲染时算好的投票者标识：登录用 uid，否则按 IP */
export function voterOf(userId: number | null | undefined, headers: Headers) {
  if (userId) return `u:${userId}`;
  const fwd = headers.get('x-forwarded-for');
  const ip = fwd?.split(',')[0]?.trim() || headers.get('x-real-ip') || headers.get('cf-connecting-ip') || 'unknown';
  return `ip:${ip}`;
}

/** 给图片列表补上点赞数与「我是否点过」 */
export async function decorateLikes<T extends { id: number }>(photos: T[], voter: string) {
  const ids = photos.map((p) => p.id);
  if (ids.length === 0) return photos.map((p) => ({ ...p, like_count: 0, liked: false }));

  const counts = await likeCounts(ids);

  const mineRows = await db
    .select({ imageId: likes.imageId })
    .from(likes)
    .where(and(eq(likes.voter, voter), inArray(likes.imageId, ids)));
  const mine = new Set(mineRows.map((r) => r.imageId));

  return photos.map((p) => ({
    ...p,
    like_count: counts.get(p.id) ?? 0,
    liked: mine.has(p.id),
  }));
}

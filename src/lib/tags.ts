import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './db';
import { imageTags, images, tags } from './db/schema';

const MAX_TAGS = 8;
const MAX_LEN = 20;

/** 规整标签：去空、去重、限长限量（大小写不敏感去重） */
export function normalizeTags(input: string | string[] | undefined | null): string[] {
  if (!input) return [];
  const raw = Array.isArray(input) ? input : input.split(/[,，\s]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const name = String(item).trim().slice(0, MAX_LEN);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** 覆盖式设置某张图的标签 */
export function setImageTags(imageId: number, names: string[]) {
  const list = normalizeTags(names);
  db.delete(imageTags).where(eq(imageTags.imageId, imageId)).run();
  if (list.length === 0) return;

  const now = Date.now();
  for (const name of list) {
    let [row] = db.select({ id: tags.id }).from(tags).where(eq(tags.name, name)).all();
    if (!row) {
      const [created] = db.insert(tags).values({ name, createdAt: now }).returning({ id: tags.id }).all();
      row = created;
    }
    if (row) {
      db.insert(imageTags).values({ imageId, tagId: row.id }).onConflictDoNothing().run();
    }
  }
}

export function getImageTags(imageId: number): string[] {
  const rows = db
    .select({ name: tags.name })
    .from(imageTags)
    .innerJoin(tags, eq(tags.id, imageTags.tagId))
    .where(eq(imageTags.imageId, imageId))
    .all();
  return rows.map((r) => r.name);
}

/** 批量取标签，供列表渲染 */
export function tagsForImages(imageIds: number[]): Map<number, string[]> {
  const map = new Map<number, string[]>();
  if (imageIds.length === 0) return map;

  const rows = db
    .select({ imageId: imageTags.imageId, name: tags.name })
    .from(imageTags)
    .innerJoin(tags, eq(tags.id, imageTags.tagId))
    .where(inArray(imageTags.imageId, imageIds))
    .all();

  for (const r of rows) {
    const arr = map.get(r.imageId) ?? [];
    arr.push(r.name);
    map.set(r.imageId, arr);
  }
  return map;
}

/** 热门标签（只统计仍然公开可见的图片） */
export function popularTags(limit = 20) {
  const rows = db
    .select({ name: tags.name, c: sql<number>`count(*)` })
    .from(imageTags)
    .innerJoin(tags, eq(tags.id, imageTags.tagId))
    .innerJoin(images, eq(images.id, imageTags.imageId))
    .where(and(eq(images.isPublic, 1), sql`${images.deletedAt} is null`))
    .groupBy(tags.name)
    .orderBy(desc(sql`count(*)`))
    .limit(limit)
    .all();
  return rows.map((r) => ({ name: r.name, count: Number(r.c) }));
}

/** 某标签下的图片 id，供广场筛选 */
export function imageIdsByTag(name: string): number[] {
  const rows = db
    .select({ imageId: imageTags.imageId })
    .from(imageTags)
    .innerJoin(tags, eq(tags.id, imageTags.tagId))
    .where(eq(tags.name, name))
    .all();
  return rows.map((r) => r.imageId);
}

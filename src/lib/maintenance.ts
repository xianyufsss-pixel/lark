import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { db } from './db';
import { images, storages } from './db/schema';
import { getDriver } from './drivers';

type ImageRef = { id: number; storageId: number; pathname: string };

/**
 * 删除图片记录前，先判断底层文件是否还被其他记录引用。
 *
 * 秒传、重复上传（例如改了水印再传同一张图）都会让多条记录指向同一个对象；
 * 直接删文件会让其他图片变成死链，所以这里按对象做一次引用计数。
 */
export async function releaseFiles(rows: ImageRef[], deletingIds: number[]) {
  if (rows.length === 0 || deletingIds.length === 0) return;

  const storageIds = [...new Set(rows.map((r) => r.storageId))];
  const storageRows = storageIds.length
    ? await db.select().from(storages).where(inArray(storages.id, storageIds))
    : [];
  const storageMap = new Map(storageRows.map((s) => [s.id, s]));

  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.storageId}:${row.pathname}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const [ref] = await db
      .select({ c: sql<number>`count(*)` })
      .from(images)
      .where(
        and(
          eq(images.storageId, row.storageId),
          eq(images.pathname, row.pathname),
          notInArray(images.id, deletingIds),
        ),
      );

    if (Number(ref?.c ?? 0) > 0) continue;

    const storage = storageMap.get(row.storageId);
    if (!storage) continue;

    try {
      await getDriver(storage).delete(row.pathname);
    } catch (err) {
      console.error('[purge] 删除文件失败', row.pathname, err);
    }
  }
}

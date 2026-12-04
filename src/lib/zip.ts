import { ZipArchive } from 'archiver';
import { Readable } from 'node:stream';
import { inArray } from 'drizzle-orm';
import { db } from './db';
import { storages, type ImageRow } from './db/schema';
import { getDriver } from './drivers';

const MAX_FILES = 500;

function uniqueName(used: Map<string, number>, filename: string) {
  const count = used.get(filename) ?? 0;
  used.set(filename, count + 1);
  if (count === 0) return filename;

  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return `${filename} (${count})`;
  return `${filename.slice(0, dot)} (${count})${filename.slice(dot)}`;
}

/**
 * 把若干图片记录打成 zip。
 * 逐张读取后写入归档，条目上限 500，避免一次性把内存打满。
 */
export async function zipImages(rows: ImageRow[], downloadName: string) {
  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('warning', (err: Error) => console.warn('[zip] warning', err.message));
  archive.on('error', (err: Error) => console.error('[zip] error', err));

  const storageIds = [...new Set(rows.map((r) => r.storageId))];
  const storageRows = storageIds.length
    ? await db.select().from(storages).where(inArray(storages.id, storageIds))
    : [];
  const storageMap = new Map(storageRows.map((s) => [s.id, s]));

  const used = new Map<string, number>();
  const limited = rows.slice(0, MAX_FILES);

  void (async () => {
    for (const row of limited) {
      const storage = storageMap.get(row.storageId);
      if (!storage) continue;
      try {
        const buf = await getDriver(storage).get(row.pathname);
        archive.append(buf, { name: uniqueName(used, row.filename) });
      } catch (err) {
        console.error('[zip] 读取图片失败', row.pathname, err);
      }
    }
    await archive.finalize();
  })();

  const stream = Readable.toWeb(archive) as unknown as ReadableStream<Uint8Array>;
  const encoded = encodeURIComponent(downloadName);

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename*=UTF-8''${encoded}.zip`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

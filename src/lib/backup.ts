import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import { Readable } from 'node:stream';
import { unzipSync } from 'fflate';
import { dbBundle } from './db';
import { DATA_DIR, STORAGE_DIR } from './config';
import { getSiteConfig, invalidateSettings } from './settings';
import { db } from './db';
import { storages, users } from './db/schema';

const VERSION = 1;

export type BackupMeta = {
  app: 'lark';
  version: number;
  createdAt: number;
  imageCount: number;
  userCount: number;
  storageCount: number;
  siteName: string;
  includeFiles: boolean;
};

function count(table: string) {
  try {
    const row = dbBundle.sqlite.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number };
    return row?.c ?? 0;
  } catch {
    return 0;
  }
}

/** VACUUM INTO 生成一致性快照，运行中也能安全导出 */
async function snapshotDb(): Promise<string> {
  const tmp = path.join(DATA_DIR, `backup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`);
  dbBundle.sqlite.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  return tmp;
}

/**
 * 导出备份。
 * 默认只含数据库（用户、图片记录、角色组、存储配置、站点设置），
 * includeFiles 为真时把本地存储目录一并打包——文件多时包会很大。
 */
export async function exportBackup(includeFiles: boolean) {
  const tmpDb = await snapshotDb();
  const site = await getSiteConfig();

  const meta: BackupMeta = {
    app: 'lark',
    version: VERSION,
    createdAt: Date.now(),
    imageCount: count('images'),
    userCount: count('users'),
    storageCount: count('storages'),
    siteName: site.siteName,
    includeFiles,
  };

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', (err: Error) => console.error('[backup] archive error', err));

  archive.file(tmpDb, { name: 'lark.db' });
  archive.append(JSON.stringify(meta, null, 2), { name: 'meta.json' });
  if (includeFiles && fs.existsSync(STORAGE_DIR)) {
    archive.directory(STORAGE_DIR, 'storage');
  }

  // 打包结束后删除临时快照
  archive.on('end', () => {
    void fsp.unlink(tmpDb).catch(() => undefined);
  });

  void archive.finalize();

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const filename = `lark-backup-${stamp}.zip`;

  return new Response(Readable.toWeb(archive) as unknown as ReadableStream<Uint8Array>, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

export type RestoreResult = {
  meta: BackupMeta | null;
  tables: string[];
  rows: number;
};

/**
 * 从 zip 恢复。
 * 表结构以当前版本为准，只覆盖两边都存在的列，避免旧备份把新列写空。
 * 整个过程在一个事务里完成，中途失败会整体回滚。
 */
export async function restoreBackup(buf: Buffer): Promise<RestoreResult> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buf));
  } catch {
    throw new Error('备份文件无法解压，请确认是本系统导出的 zip');
  }

  const dbEntry = files['lark.db'];
  if (!dbEntry) throw new Error('备份里没有 lark.db，可能不是本站导出的文件');

  let meta: BackupMeta | null = null;
  if (files['meta.json']) {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(files['meta.json'])) as BackupMeta;
      if (parsed.app !== 'lark') throw new Error('bad app');
      meta = parsed;
    } catch {
      throw new Error('备份的 meta.json 无法解析');
    }
  }

  const { sqlite } = dbBundle;
  const tmp = path.join(DATA_DIR, `restore-${Date.now()}.db`);
  await fsp.writeFile(tmp, Buffer.from(dbEntry));

  let rows = 0;
  const restored: string[] = [];

  try {
    sqlite.exec(`ATTACH DATABASE '${tmp.replace(/'/g, "''")}' AS bak`);

    const mainTables = (
      sqlite
        .prepare(`SELECT name FROM main.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`)
        .all() as { name: string }[]
    ).map((r) => r.name);

    const bakTables = new Set(
      (
        sqlite
          .prepare(`SELECT name FROM bak.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`)
          .all() as { name: string }[]
      ).map((r) => r.name),
    );

    const columnsOf = (schema: string, table: string) =>
      (sqlite.prepare(`PRAGMA ${schema}.table_info(${table})`).all() as { name: string }[]).map((r) => r.name);

    sqlite.exec('BEGIN');
    try {
      for (const table of mainTables) {
        if (!bakTables.has(table)) continue;
        const cols = columnsOf('main', table).filter((c) => columnsOf('bak', table).includes(c));
        if (cols.length === 0) continue;
        const list = cols.map((c) => `"${c}"`).join(', ');
        sqlite.exec(`DELETE FROM main."${table}"`);
        sqlite.exec(`INSERT INTO main."${table}" (${list}) SELECT ${list} FROM bak."${table}"`);
        restored.push(table);
        rows += (sqlite.prepare(`SELECT COUNT(*) AS c FROM main."${table}"`).get() as { c: number }).c;
      }
      sqlite.exec('COMMIT');
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw err;
    }

    sqlite.exec('DETACH DATABASE bak');
  } finally {
    await fsp.unlink(tmp).catch(() => undefined);
  }

  // 设置与角色组都有进程内缓存，恢复后必须失效
  invalidateSettings();

  // 恢复后重算容量，避免备份里的计数与图片记录不一致
  db.update(users).set({ capacityUsed: 0 }).run();
  dbBundle.sqlite.exec(`UPDATE users SET capacity_used =
    (SELECT COALESCE(SUM(size), 0) FROM images WHERE images.user_id = users.id AND images.deleted_at IS NULL)`);

  return { meta, tables: restored, rows };
}

/** 备份概览，用于后台展示上一次导出信息 */
export async function backupSummary() {
  const [storageCount] = await db.select({ id: storages.id }).from(storages).limit(1);
  return {
    version: VERSION,
    databaseSize: fs.existsSync(path.join(DATA_DIR, 'lark.db'))
      ? fs.statSync(path.join(DATA_DIR, 'lark.db')).size
      : 0,
    hasStorage: !!storageCount,
  };
}

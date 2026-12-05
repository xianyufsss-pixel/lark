import path from 'node:path';
import { DATA_DIR } from './config';

/**
 * 数据库引擎配置抽象层。
 *
 * 运行时主引擎为嵌入式 SQLite（better-sqlite3，同步 API），零配置即可运行。
 * 本层负责：
 *   1) 解析 DATABASE_URL / LARK_DB_ENGINE，识别目标引擎（sqlite / postgres / mysql）
 *   2) 为 drizzle-kit 提供方言配置，生成 PG / MySQL 迁移脚本
 *   3) 供跨引擎数据迁移向导读取连接参数
 *
 * 设计取舍：Web 进程的应用层查询保持 SQLite 同步 API；
 * PostgreSQL / MySQL 作为「迁移目标 + 方言迁移产物」支持，
 * 通过 db:migrate-engine 把 SQLite 数据完整搬到目标引擎。
 */

export type DbEngine = 'sqlite' | 'postgres' | 'mysql';

export type EngineConfig =
  | { engine: 'sqlite'; url: string; file: string }
  | { engine: 'postgres'; url: string; host: string; port: number; database: string; user: string; password: string; ssl: boolean }
  | { engine: 'mysql'; url: string; host: string; port: number; database: string; user: string; password: string };

export const DEFAULT_SQLITE_FILE = path.join(DATA_DIR, 'lark.db');

/** 解析 DATABASE_URL 或 LARK_DB_ENGINE + 分量参数 */
export function resolveEngineConfig(): EngineConfig {
  const rawUrl = (process.env.DATABASE_URL || '').trim();
  const explicit = (process.env.LARK_DB_ENGINE || '').trim().toLowerCase();

  if (rawUrl) {
    if (/^postgres(ql)?:\/\//i.test(rawUrl)) return parsePostgres(rawUrl);
    if (/^mysql:\/\//i.test(rawUrl)) return parseMysql(rawUrl);
    if (/^file:/i.test(rawUrl) || rawUrl.endsWith('.db') || rawUrl.endsWith('.sqlite')) {
      return { engine: 'sqlite', url: rawUrl, file: rawUrl.replace(/^file:/i, '') };
    }
  }

  if (explicit === 'postgres' || explicit === 'postgresql') {
    const host = process.env.PGHOST || 'localhost';
    const port = Number(process.env.PGPORT) || 5432;
    const database = process.env.PGDATABASE || 'lark';
    const user = process.env.PGUSER || 'lark';
    const password = process.env.PGPASSWORD || '';
    const ssl = process.env.PGSSL === '1';
    const url = `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
    return { engine: 'postgres', url, host, port, database, user, password, ssl };
  }
  if (explicit === 'mysql') {
    const host = process.env.MYSQL_HOST || 'localhost';
    const port = Number(process.env.MYSQL_PORT) || 3306;
    const database = process.env.MYSQL_DATABASE || 'lark';
    const user = process.env.MYSQL_USER || 'lark';
    const password = process.env.MYSQL_PASSWORD || '';
    const url = `mysql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
    return { engine: 'mysql', url, host, port, database, user, password };
  }

  return { engine: 'sqlite', url: `file:${DEFAULT_SQLITE_FILE}`, file: DEFAULT_SQLITE_FILE };
}

function parsePostgres(url: string): EngineConfig {
  const u = new URL(url);
  return {
    engine: 'postgres', url,
    host: u.hostname, port: Number(u.port) || 5432,
    database: decodeURIComponent(u.pathname.slice(1)) || 'lark',
    user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
    ssl: u.searchParams.get('ssl') === 'require' || u.searchParams.get('sslmode') === 'require',
  };
}

function parseMysql(url: string): EngineConfig {
  const u = new URL(url);
  return {
    engine: 'mysql', url,
    host: u.hostname, port: Number(u.port) || 3306,
    database: decodeURIComponent(u.pathname.slice(1)) || 'lark',
    user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
  };
}

/** 供 drizzle.config.ts 使用：返回 dialect 与连接 credentials */
export function drizzleConfigFor() {
  const cfg = resolveEngineConfig();
  if (cfg.engine === 'postgres') {
    return { dialect: 'postgresql' as const, dbCredentials: { url: cfg.url } };
  }
  if (cfg.engine === 'mysql') {
    return { dialect: 'mysql' as const, dbCredentials: { url: cfg.url } };
  }
  return { dialect: 'sqlite' as const, dbCredentials: { url: cfg.file } };
}

export function engineLabel(): string {
  return resolveEngineConfig().engine;
}

import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import { DB_FILE, DATA_DIR, ensureDirs } from '../config';
import { hashPassword } from '../crypto';
import * as schema from './schema';

const DDL = `
CREATE TABLE IF NOT EXISTS role_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  max_capacity INTEGER NOT NULL DEFAULT 0,
  max_file_size INTEGER NOT NULL DEFAULT 0,
  allowed_ext TEXT NOT NULL DEFAULT 'jpg,jpeg,png,gif,webp,avif',
  rate_per_min INTEGER NOT NULL DEFAULT 0,
  rate_per_day INTEGER NOT NULL DEFAULT 0,
  allow_guest INTEGER NOT NULL DEFAULT 0,
  retention_days INTEGER NOT NULL DEFAULT 0,
  permissions TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  name TEXT NOT NULL,
  role_group_id INTEGER NOT NULL DEFAULT 1,
  capacity_used INTEGER NOT NULL DEFAULT 0,
  is_admin INTEGER NOT NULL DEFAULT 0,
  is_guest INTEGER NOT NULL DEFAULT 0,
  avatar TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  last_login_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS storages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  driver TEXT NOT NULL DEFAULT 'local',
  config TEXT NOT NULL DEFAULT '{}',
  public_url TEXT NOT NULL DEFAULT '',
  path_template TEXT NOT NULL DEFAULT '{Y}/{m}/{d}/{hash}.{ext}',
  is_default INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS storage_role_group (
  storage_id INTEGER NOT NULL,
  role_group_id INTEGER NOT NULL,
  PRIMARY KEY (storage_id, role_group_id)
);

CREATE TABLE IF NOT EXISTS albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  password TEXT NOT NULL DEFAULT '',
  is_public INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  storage_id INTEGER NOT NULL,
  album_id INTEGER,
  filename TEXT NOT NULL,
  pathname TEXT NOT NULL,
  mimetype TEXT NOT NULL,
  extension TEXT NOT NULL,
  size INTEGER NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  md5 TEXT NOT NULL,
  sha1 TEXT NOT NULL DEFAULT '',
  is_public INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  deleted_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_images_user_created ON images(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_images_md5 ON images(md5);
CREATE INDEX IF NOT EXISTS idx_images_album ON images(album_id);
CREATE INDEX IF NOT EXISTS idx_images_pathname ON images(pathname);

CREATE TABLE IF NOT EXISTS tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL DEFAULT '',
  abilities TEXT NOT NULL DEFAULT '*',
  expires_at INTEGER,
  last_used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  image_id INTEGER,
  album_id INTEGER,
  password TEXT NOT NULL DEFAULT '',
  expires_at INTEGER,
  max_views INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shares_user ON shares(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS email_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  code TEXT,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_tokens_hash ON email_tokens(token_hash);

CREATE TABLE IF NOT EXISTS likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER NOT NULL,
  voter TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_likes_unique ON likes(image_id, voter);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  handled_at INTEGER,
  handled_by INTEGER
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS image_tags (
  image_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  PRIMARY KEY (image_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_image_tags_tag ON image_tags(tag_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

function createDb() {
  ensureDirs();
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  const sqlite = new Database(DB_FILE);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(DDL);

  migrate(sqlite);
  bootstrap(sqlite);

  return { sqlite, db: drizzle(sqlite, { schema }) };
}

/** 旧版本数据库的增量迁移：只补列，不动已有数据 */
function migrate(sqlite: Database.Database) {
  const hasColumn = (table: string, column: string) => {
    const rows = sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    return rows.some((r) => r.name === column);
  };
  const addColumn = (table: string, column: string, ddl: string) => {
    if (hasColumn(table, column)) return;
    try {
      sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
    } catch (err) {
      // 构建或热更新时多个进程可能同时迁移，重复加列直接忽略
      if (!/duplicate column/i.test(String(err))) throw err;
    }
  };

  addColumn('role_groups', 'rate_per_day', 'rate_per_day INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'allow_guest', 'allow_guest INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'retention_days', 'retention_days INTEGER NOT NULL DEFAULT 0');
  addColumn('images', 'expires_at', 'expires_at INTEGER');
  addColumn('users', 'last_login_at', 'last_login_at INTEGER');
  addColumn('users', 'avatar', 'avatar TEXT');
  addColumn('role_groups', 'rate_per_hour', 'rate_per_hour INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'max_concurrent', 'max_concurrent INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'min_width', 'min_width INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'max_width', 'max_width INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'min_height', 'min_height INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'max_height', 'max_height INTEGER NOT NULL DEFAULT 0');
  addColumn('users', 'is_guest', 'is_guest INTEGER NOT NULL DEFAULT 0');

  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_images_expires ON images(expires_at)');
}

/** 首次启动时准备默认角色组、存储与管理员账号 */
function bootstrap(sqlite: Database.Database) {
  const now = Date.now();

  const roleCount = sqlite.prepare('SELECT COUNT(*) AS c FROM role_groups').get() as { c: number };
  if (roleCount.c === 0) {
    sqlite
      .prepare(
        `INSERT INTO role_groups (name, is_default, max_capacity, max_file_size, allowed_ext, rate_per_min, permissions, created_at)
         VALUES (?, 1, ?, ?, ?, ?, ?, ?)`,
      )
      .run('默认角色组', 2 * 1024 * 1024 * 1024, 10 * 1024 * 1024, 'jpg,jpeg,png,gif,webp,avif', 60, '{}', now);
  }

  const storageCount = sqlite.prepare('SELECT COUNT(*) AS c FROM storages').get() as { c: number };
  if (storageCount.c === 0) {
    sqlite
      .prepare(
        `INSERT INTO storages (name, driver, config, public_url, path_template, is_default, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, 1, 1, ?)`,
      )
      .run('本地存储', 'local', '{}', '', '{Y}/{m}/{d}/{hash}.{ext}', now);
  }

  const userCount = sqlite.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number };
  if (userCount.c === 0) {
    const email = process.env.ADMIN_EMAIL || 'admin@lark.local';
    const password = process.env.ADMIN_PASSWORD || 'lark1234';
    sqlite
      .prepare(
        `INSERT INTO users (email, password, name, role_group_id, capacity_used, is_admin, status, created_at)
         VALUES (?, ?, ?, 1, 0, 1, 'active', ?)`,
      )
      .run(email, hashPassword(password), '管理员', now);
  }
}

type DbBundle = ReturnType<typeof createDb>;

const globalForDb = globalThis as unknown as { __larkDb?: DbBundle };

export const dbBundle: DbBundle = globalForDb.__larkDb ?? createDb();
if (process.env.NODE_ENV !== 'production') globalForDb.__larkDb = dbBundle;

export const db = dbBundle.db;
export { schema };

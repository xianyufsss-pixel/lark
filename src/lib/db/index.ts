import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import { DB_FILE, DATA_DIR, ensureDirs } from '../config';
import { hashPassword } from '../crypto';
import * as schema from './schema';

export const DDL = `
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

CREATE TABLE IF NOT EXISTS folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  parent_id INTEGER,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ip_blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invite_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  created_by INTEGER NOT NULL DEFAULT 0,
  used_by INTEGER,
  used_at INTEGER,
  expires_at INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS moderation_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER NOT NULL,
  label TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS login_locks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS webhooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL,
  secret TEXT NOT NULL DEFAULT '',
  events TEXT NOT NULL DEFAULT '*',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_status INTEGER,
  last_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  webhook_id INTEGER NOT NULL,
  event TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '',
  status INTEGER,
  error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS api_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  token_id INTEGER,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status INTEGER NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_api_logs_created ON api_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_api_logs_user ON api_logs(user_id);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  provider TEXT NOT NULL,
  provider_uid TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE(provider, provider_uid)
);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  days INTEGER NOT NULL DEFAULT 30,
  role_group_id INTEGER,
  bonus_capacity INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  plan_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  pay_driver TEXT NOT NULL DEFAULT '',
  coupon_code TEXT NOT NULL DEFAULT '',
  paid_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'fixed',
  value INTEGER NOT NULL,
  min_amount INTEGER NOT NULL DEFAULT 0,
  max_use INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS feedbacks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  content TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  show_in_nav INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS image_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER NOT NULL,
  pathname TEXT NOT NULL,
  size INTEGER NOT NULL,
  mimetype TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  image_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, image_id)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  plan_id INTEGER,
  role_group_id INTEGER,
  bonus_capacity INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id, day, kind)
);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued',
  priority INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  run_at INTEGER NOT NULL DEFAULT 0,
  locked_at INTEGER,
  last_error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_claim ON jobs(status, run_at, priority);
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
  addColumn('role_groups', 'compress_quality', 'compress_quality INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'max_edge', 'max_edge INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'convert_webp', 'convert_webp INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'strip_exif', 'strip_exif INTEGER NOT NULL DEFAULT 0');
  addColumn('role_groups', 'need_review', 'need_review INTEGER NOT NULL DEFAULT 0');
  addColumn('images', 'review_status', "review_status TEXT NOT NULL DEFAULT 'approved'");
  addColumn('images', 'description', "description TEXT NOT NULL DEFAULT ''");
  addColumn('role_groups', 'bind_domain', "bind_domain TEXT NOT NULL DEFAULT ''");
  addColumn('albums', 'cover_image_id', 'cover_image_id INTEGER');
  addColumn('images', 'reviewed_by', 'reviewed_by INTEGER');
  addColumn('images', 'reviewed_at', 'reviewed_at INTEGER');
  addColumn('images', 'original_size', 'original_size INTEGER NOT NULL DEFAULT 0');
  addColumn('images', 'views', 'views INTEGER NOT NULL DEFAULT 0');
  addColumn('images', 'pipeline', "pipeline TEXT NOT NULL DEFAULT ''");
  addColumn('users', 'totp_secret', 'totp_secret TEXT');
  addColumn('users', 'totp_backup', 'totp_backup TEXT');
  addColumn('images', 'folder_id', 'folder_id INTEGER');
  addColumn('images', 'dhash', "dhash TEXT NOT NULL DEFAULT ''");
  addColumn('images', 'dominant_color', "dominant_color TEXT NOT NULL DEFAULT ''");
  addColumn('images', 'exif', "exif TEXT NOT NULL DEFAULT ''");
  addColumn('images', 'favorites', 'favorites INTEGER NOT NULL DEFAULT 0');
  addColumn('users', 'theme', "theme TEXT NOT NULL DEFAULT 'system'");
  addColumn('users', 'vip_expires_at', 'vip_expires_at INTEGER');
  addColumn('orders', 'transaction_id', "transaction_id TEXT NOT NULL DEFAULT ''");

  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_images_expires ON images(expires_at)');
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_images_folder ON images(folder_id)');
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_images_dhash ON images(dhash)');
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

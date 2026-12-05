/**
 * 跨数据库引擎迁移向导：从 SQLite 导出全量数据，生成目标引擎可执行的 SQL 脚本。
 *
 *   pnpm db:migrate-engine postgres   # 生成 PostgreSQL 脚本
 *   pnpm db:migrate-engine mysql      # 生成 MySQL 脚本
 *   pnpm db:migrate-engine sqlite     # 生成本地 SQLite 备份 SQL
 *
 * 产物：data/migrate-<engine>-<timestamp>.sql
 * 包含：目标方言建表 DDL + 全部数据的 INSERT 语句（按外键顺序）。
 * 生成后用目标库的客户端执行即可，例如：
 *   psql "$DATABASE_URL" -f data/migrate-postgres-xxx.sql
 *   mysql -u root -p lark < data/migrate-mysql-xxx.sql
 *
 * 说明：这是「运行时保持 SQLite 同步 API + 迁出到 PG/MySQL」的务实路径。
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DB_FILE, DATA_DIR } from '../lib/config';
import { generateDdl, sqlLiteral, quoteIdent, type Dialect } from '../lib/sql-dialect';

const arg = (process.argv[2] || '').toLowerCase();
const dialect: Dialect = arg === 'postgres' || arg === 'postgresql' || arg === 'mysql' ? (arg === 'mysql' ? 'mysql' : 'postgres') : 'sqlite';

// 按依赖顺序：被引用表在前，保证 INSERT 不违反外键
const TABLES = [
  'role_groups', 'users', 'storages', 'storage_role_group', 'albums', 'folders',
  'settings', 'tags', 'image_tags', 'images', 'tokens', 'audit_logs', 'shares',
  'email_tokens', 'likes', 'reports', 'ip_blocks', 'invite_codes', 'moderation_logs',
  'login_locks', 'webhooks', 'webhook_logs', 'api_logs', 'oauth_accounts',
  'plans', 'orders', 'coupons', 'tickets', 'ticket_messages', 'feedbacks', 'pages',
  'image_versions', 'favorites', 'subscriptions', 'ai_usage', 'jobs',
];

function main() {
  if (!fs.existsSync(DB_FILE)) {
    console.error(`数据库不存在：${DB_FILE}`);
    process.exit(1);
  }
  const sqlite = new Database(DB_FILE, { readonly: true });
  const lines: string[] = [];
  lines.push(`-- Lark 跨引擎迁移脚本`);
  lines.push(`-- 目标方言：${dialect}`);
  lines.push(`-- 生成时间：${new Date().toISOString()}`);
  lines.push(`-- 源库：${DB_FILE}`);
  lines.push('');

  // 建表 DDL
  lines.push(generateDdl(dialect));
  lines.push('');

  // 数据
  for (const table of TABLES) {
    let rows: Record<string, unknown>[];
    try {
      rows = sqlite.prepare(`SELECT * FROM "${table}"`).all() as Record<string, unknown>[];
    } catch {
      continue; // 老库可能没有该表
    }
    if (!rows.length) continue;
    const cols = Object.keys(rows[0]);
    const colList = cols.map((c) => quoteIdent(c, dialect)).join(', ');
    lines.push(`-- ${table}: ${rows.length} 行`);
    for (const row of rows) {
      const vals = cols.map((c) => sqlLiteral(row[c], dialect)).join(', ');
      lines.push(`INSERT INTO ${quoteIdent(table, dialect)} (${colList}) VALUES (${vals});`);
    }
    lines.push('');
  }

  sqlite.close();

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const out = path.join(DATA_DIR, `migrate-${dialect}-${stamp}.sql`);
  fs.writeFileSync(out, lines.join('\n'), 'utf8');
  const size = (fs.statSync(out).size / 1024).toFixed(1);
  console.log(`迁移脚本已生成：${out} (${size} KB)`);
  console.log(`方言：${dialect}；表数：${TABLES.length}（含空表跳过）`);
  if (dialect === 'postgres') console.log(`执行：psql "$DATABASE_URL" -f "${out}"`);
  if (dialect === 'mysql') console.log(`执行：mysql -u <user> -p <db> < "${out}"`);
}

main();

import type { Config } from 'drizzle-kit';

/**
 * drizzle-kit 迁移配置。
 * 应用层 schema 采用 sqliteTable（运行时主引擎为嵌入式 SQLite），
 * 故 drizzle-kit 的 dialect 固定 sqlite；PostgreSQL / MySQL 的建表与数据迁移
 * 通过 `pnpm db:migrate-engine` 走中立方言 DDL 生成器（见 src/lib/sql-dialect.ts）。
 */
export default {
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.LARK_DATA_DIR ? `${process.env.LARK_DATA_DIR}/lark.db` : './data/lark.db',
  },
} satisfies Config;

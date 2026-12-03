import type { Config } from 'drizzle-kit';

export default {
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.LARK_DATA_DIR ? `${process.env.LARK_DATA_DIR}/lark.db` : './data/lark.db',
  },
} satisfies Config;

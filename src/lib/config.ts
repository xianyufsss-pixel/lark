import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** 所有运行期数据（数据库、图片、变体缓存）都落在这里 */
export const DATA_DIR = process.env.LARK_DATA_DIR || path.join(process.cwd(), 'data');
export const STORAGE_DIR = path.join(DATA_DIR, 'storage');
export const VARIANT_DIR = path.join(DATA_DIR, 'variants');
export const DB_FILE = path.join(DATA_DIR, 'lark.db');
/** 分片上传的临时目录：<CHUNK_DIR>/<userId>/<uploadId>/<index>.part */
export const CHUNK_DIR = path.join(DATA_DIR, 'chunks');

/** 图片对外访问的基地址，例如 https://img.example.com */
export const PUBLIC_BASE = (process.env.LARK_PUBLIC_URL || '').replace(/\/+$/, '');

export function ensureDirs() {
  for (const dir of [DATA_DIR, STORAGE_DIR, VARIANT_DIR, CHUNK_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

let cachedSecret: Buffer | null = null;

/**
 * 应用密钥：用于签名会话、加密存储凭据。
 * 优先读环境变量；否则在 data 目录生成一次并复用。
 */
export function getSecret(): Buffer {
  if (cachedSecret) return cachedSecret;
  if (process.env.LARK_SECRET) {
    cachedSecret = crypto.createHash('sha256').update(process.env.LARK_SECRET).digest();
    return cachedSecret;
  }
  ensureDirs();
  const file = path.join(DATA_DIR, '.secret');
  if (fs.existsSync(file)) {
    cachedSecret = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex');
    return cachedSecret;
  }
  const secret = crypto.randomBytes(32);
  fs.writeFileSync(file, secret.toString('hex'), { mode: 0o600 });
  cachedSecret = secret;
  return secret;
}

export function publicUrlFor(key: string) {
  if (PUBLIC_BASE) return `${PUBLIC_BASE}/i/${key}`;
  return `/i/${key}`;
}

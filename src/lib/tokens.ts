import { randomToken, sha256 } from './crypto';

/** 生成形如 1|xxxxxxxx 的令牌；数据库只存哈希 */
export function issueToken() {
  const raw = `1|${randomToken(20)}`;
  return { raw, hash: sha256(raw), prefix: raw.slice(0, 8) };
}

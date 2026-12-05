import { dbBundle } from './db';

export type LinkConfig = { cdnDomain: string; params: string };

let cached: { at: number; value: LinkConfig } | null = null;
const TTL = 5_000;

/** 同步读取直链配置：CDN 域名前缀 + 自定义查询参数（serializeImage 为同步函数） */
export function getLinkConfig(): LinkConfig {
  if (cached && Date.now() - cached.at < TTL) return cached.value;
  let value: LinkConfig = { cdnDomain: '', params: '' };
  try {
    const rows = dbBundle.sqlite
      .prepare("SELECT key, value FROM settings WHERE key IN ('cdn_domain','link_params')")
      .all() as { key: string; value: string }[];
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    value = {
      cdnDomain: (map.cdn_domain ?? '').trim().replace(/\/+$/, ''),
      params: (map.link_params ?? '').trim(),
    };
  } catch {
    /* 表未就绪时用默认值 */
  }
  cached = { at: Date.now(), value };
  return value;
}

export function invalidateLinkConfig() {
  cached = null;
}

/** 给图片直链应用 CDN 域名与自定义查询参数 */
export function applyLinkConfig(url: string): string {
  const cfg = getLinkConfig();
  let out = url;
  if (cfg.cdnDomain && out.startsWith('/')) {
    out = `${cfg.cdnDomain}${out}`;
  }
  if (cfg.params) {
    const clean = cfg.params.replace(/^\?/, '');
    if (clean) out += (out.includes('?') ? '&' : '?') + clean;
  }
  return out;
}

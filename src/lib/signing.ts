import crypto from 'node:crypto';
import { getSecret } from './config';
import type { AntiHotlink } from './settings';

/** 签名只覆盖对象路径与过期时间，变换参数不参与，便于 CDN 缓存 */
export function signPath(pathname: string, expiresAt: number) {
  return crypto
    .createHmac('sha256', getSecret())
    .update(`${pathname}:${expiresAt}`)
    .digest('hex')
    .slice(0, 32);
}

export function signedQuery(pathname: string, ttlSeconds = 3600) {
  const expires = Math.floor(Date.now() / 1000) + Math.max(60, ttlSeconds);
  return { e: expires, s: signPath(pathname, expires) };
}

export function verifySignature(pathname: string, params: URLSearchParams) {
  const expires = Number(params.get('e'));
  const sig = params.get('s') || '';
  if (!expires || !sig) return false;
  if (expires * 1000 < Date.now()) return false;

  const expected = signPath(pathname, expires);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** 支持精确域名与通配 *.example.com */
function domainMatches(hostname: string, pattern: string) {
  const rule = pattern.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!rule) return false;
  const host = hostname.toLowerCase();
  if (rule.startsWith('*.')) return host.endsWith(rule.slice(1));
  return host === rule;
}

export function refererAllowed(
  referer: string | null,
  config: AntiHotlink,
  selfHost: string,
): boolean {
  if (!referer) return config.allowEmpty;
  let url: URL;
  try {
    url = new URL(referer);
  } catch {
    return config.allowEmpty;
  }

  // 站内引用永远放行（管理后台预览、分享页）
  if (url.host === selfHost) return true;
  return config.domains.some((d) => domainMatches(url.hostname, d));
}

export function hostOf(req: Request) {
  const raw = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000';
  return raw.split(',')[0].trim();
}

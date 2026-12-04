import { NextResponse } from 'next/server';

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

export function formatBytes(bytes: number, digits = 1): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${value.toFixed(i === 0 ? 0 : digits)} ${units[i]}`;
}

export function formatDate(ts: number | null | undefined) {
  if (!ts) return '—';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 渲染路径模板：{Y} {m} {d} {hash} {ext} {rand} {name} */
export function buildPathname(
  template: string,
  vars: { hash: string; ext: string; name?: string; rand?: string },
) {
  const now = new Date();
  return template
    .replace(/\{Y\}/g, String(now.getFullYear()))
    .replace(/\{m\}/g, pad(now.getMonth() + 1))
    .replace(/\{d\}/g, pad(now.getDate()))
    .replace(/\{H\}/g, pad(now.getHours()))
    .replace(/\{hash\}/g, vars.hash)
    .replace(/\{ext\}/g, vars.ext)
    .replace(/\{rand\}/g, vars.rand ?? '')
    .replace(/\{name\}/g, vars.name ?? vars.hash);
}

/** 去掉路径里的 .. 与开头的斜杠，防穿越 */
export function sanitizePathname(p: string) {
  return p
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

/**
 * 推断对外可访问的站点源地址。
 * 反向代理常把 x-forwarded-host 写成内网地址（127.0.0.1），
 * 直接使用会生成 https://127.0.0.1/i/... 这种前端加载不了的链接，
 * 所以这里跳过私网地址；全部不可用时返回空串，让调用方退化为相对路径。
 */
const PRIVATE_HOST =
  /^(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|0\.0\.0\.0|\[?::1\]?|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3})(:\d+)?$/i;

export function originFromHeaders(headers: Headers) {
  const fixed = (process.env.LARK_PUBLIC_URL || '').replace(/\/+$/, '');
  if (fixed) return fixed;

  const candidates = [
    headers.get('x-forwarded-host'),
    headers.get('x-original-host'),
    headers.get('x-forwarded-server'),
    headers.get('host'),
  ];
  const host = candidates
    .map((h) => (h ? h.split(',')[0].trim() : ''))
    .find((h) => h && !PRIVATE_HOST.test(h));

  if (!host) {
    // 代理连 Host 都改写成内网地址时，退而用浏览器带来的 Referer 还原对外地址
    const referer = headers.get('referer');
    if (referer) {
      try {
        const u = new URL(referer);
        if (!PRIVATE_HOST.test(u.host)) return `${u.protocol}//${u.host}`;
      } catch {
        /* 忽略非法 Referer */
      }
    }
    return '';
  }

  const protoHeader = (headers.get('x-forwarded-proto') || '').split(',')[0].trim();
  if (protoHeader) return `${protoHeader}://${host}`;
  return `https://${host}`;
}

export function requestOrigin(req: Request) {
  return originFromHeaders(req.headers);
}

/**
 * 取客户端 IP。反向代理链路上取 X-Forwarded-For 的第一段。
 * 仅用于限流与审计，不参与权限判断。
 */
type HeaderBag = { get(name: string): string | null };

export function clientIpFromHeaders(req: HeaderBag) {
  const fwd = req.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0].trim();
    if (first) return first.replace(/^::ffff:/, '');
  }
  return req.get('cf-connecting-ip') || req.get('x-real-ip') || req.get('x-client-ip') || 'unknown';
}

export function clientIp(req: { headers: HeaderBag }) {
  return clientIpFromHeaders(req.headers);
}

export function apiOk<T>(data: T, message = 'successful') {
  return NextResponse.json({ status: 'success', message, data, time: Math.floor(Date.now() / 1000) });
}

/**
 * 与兰空一致：业务失败返回 HTTP 200 + status: error，
 * 只有鉴权失败才用 401。
 */
export function apiError(message: string, status = 200) {
  return NextResponse.json({ status: 'error', message, time: Math.floor(Date.now() / 1000) }, { status });
}

export function paginate(page: number, perPage: number, total: number) {
  return {
    current_page: page,
    per_page: perPage,
    total,
    last_page: Math.max(1, Math.ceil(total / perPage)),
  };
}

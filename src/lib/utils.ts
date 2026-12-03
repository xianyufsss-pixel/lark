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

export function requestOrigin(req: Request) {
  const proto = req.headers.get('x-forwarded-proto') || 'http';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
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

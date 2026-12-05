import { dbBundle } from './db';

/** 轻量记录 API 调用（同步，不阻塞响应；失败静默） */
export function logApiCall(opts: {
  userId?: number | null;
  tokenId?: number | null;
  method: string;
  path: string;
  status: number;
  ip?: string;
}) {
  try {
    dbBundle.sqlite
      .prepare(
        'INSERT INTO api_logs (user_id, token_id, method, path, status, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(opts.userId ?? null, opts.tokenId ?? null, opts.method, opts.path, opts.status, opts.ip ?? '', Date.now());
  } catch {
    /* ignore */
  }
}

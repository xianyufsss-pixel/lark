import { db } from './db';
import { auditLogs } from './db/schema';
import { clientIp } from './utils';

type LogInput = {
  userId?: number | null;
  action: string;
  target?: string;
  req?: Request | { headers: { get(name: string): string | null } };
};

/**
 * 写审计日志。日志是旁路能力，任何失败都不能影响主流程，
 * 因此这里吞掉异常（例如数据库写锁、磁盘满）。
 */
export function logAction({ userId = null, action, target = '', req }: LogInput) {
  let ip = '';
  if (req) {
    try {
      ip = clientIp(req as never);
    } catch {
      ip = '';
    }
  }

  try {
    db.insert(auditLogs)
      .values({
        userId,
        action,
        target: target.slice(0, 400),
        ip: ip.slice(0, 64),
        createdAt: Date.now(),
      })
      .run();
  } catch {
    /* 忽略 */
  }
}

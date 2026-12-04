import { and, eq, gte, sql } from 'drizzle-orm';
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

/** 统计某 IP 在时间窗内的某类动作次数，用于按小时限流 */
export function countRecent(action: string, ip: string, since: number) {
  try {
    const [row] = db
      .select({ c: sql<number>`count(*)` })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, action), eq(auditLogs.ip, ip), gte(auditLogs.createdAt, since)))
      .all();
    return Number(row?.c ?? 0);
  } catch {
    return 0;
  }
}

/** 统计某用户在某时间窗内的某类动作次数 */
export function countRecentByUser(action: string, userId: number, since: number) {
  try {
    const [row] = db
      .select({ c: sql<number>`count(*)` })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, action), eq(auditLogs.userId, userId), gte(auditLogs.createdAt, since)))
      .all();
    return Number(row?.c ?? 0);
  } catch {
    return 0;
  }
}

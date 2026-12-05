import { eq } from 'drizzle-orm';
import { db } from './db';
import { loginLocks } from './db/schema';

const MAX_FAILURES = 8;
const LOCK_MS = 15 * 60_000;

export type LockCheck = { locked: boolean; remainingSec?: number };

/** 检查是否被锁定 */
export function checkLock(key: string): LockCheck {
  const row = db.select().from(loginLocks).where(eq(loginLocks.key, key)).get();
  if (!row) return { locked: false };
  if (row.lockedUntil && row.lockedUntil > Date.now()) {
    return { locked: true, remainingSec: Math.ceil((row.lockedUntil - Date.now()) / 1000) };
  }
  return { locked: false };
}

/** 记录一次失败，达到阈值后锁定；返回是否被锁定 */
export function recordFailure(key: string): LockCheck {
  const row = db.select().from(loginLocks).where(eq(loginLocks.key, key)).get();
  const now = Date.now();
  const failures = (!row || (row.lockedUntil && row.lockedUntil < now) ? 0 : row.failures) + 1;
  const lockedUntil = failures >= MAX_FAILURES ? now + LOCK_MS : null;
  db.insert(loginLocks)
    .values({ key, failures, lockedUntil, updatedAt: now })
    .onConflictDoUpdate({
      target: loginLocks.key,
      set: { failures, lockedUntil, updatedAt: now },
    })
    .run();
  return lockedUntil ? { locked: true, remainingSec: Math.ceil(LOCK_MS / 1000) } : { locked: false };
}

/** 登录成功后清零 */
export function clearFailures(key: string) {
  db.delete(loginLocks).where(eq(loginLocks.key, key)).run();
}

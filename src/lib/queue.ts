import { and, asc, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from './db';
import { jobs } from './db/schema';

/**
 * 基于 SQLite 的轻量任务队列：零外部依赖（不需要 Redis），
 * Web 进程入队，Worker 进程轮询领取。适合中小规模自建部署。
 * 多 Worker 靠 locked_at + 原子 UPDATE 抢占，不重复消费。
 */

export type JobType =
  | 'thumb' | 'reprocess' | 'moderate' | 'cdn_purge'
  | 'webhook' | 'ai_tag' | 'variant' | 'cleanup' | (string & {});

export type EnqueueOptions = {
  payload?: Record<string, unknown>;
  priority?: number;
  /** 延迟多少毫秒后可执行 */
  delayMs?: number;
  maxAttempts?: number;
};

/** 入队，返回任务 id */
export function enqueue(type: JobType, opts: EnqueueOptions = {}): number {
  const now = Date.now();
  const [row] = db
    .insert(jobs)
    .values({
      type,
      payload: JSON.stringify(opts.payload ?? {}),
      status: 'queued',
      priority: opts.priority ?? 0,
      maxAttempts: opts.maxAttempts ?? 3,
      runAt: now + (opts.delayMs ?? 0),
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: jobs.id })
    .all();
  return row.id;
}

/** 批量入队 */
export function enqueueMany(items: { type: JobType; payload?: Record<string, unknown>; priority?: number }[]): number {
  const now = Date.now();
  const rows = db
    .insert(jobs)
    .values(
      items.map((it) => ({
        type: it.type,
        payload: JSON.stringify(it.payload ?? {}),
        status: 'queued',
        priority: it.priority ?? 0,
        runAt: now,
        createdAt: now,
        updatedAt: now,
      })),
    )
    .returning({ id: jobs.id })
    .all();
  return rows.length;
}

export type JobRow = typeof jobs.$inferSelect;

/**
 * 原子领取一个任务：把 queued 且到期的任务标记为 running + locked_at。
 * 用单条 UPDATE ... WHERE status='queued' 保证并发 Worker 不重复领取。
 */
export function claimJob(workerId: string): JobRow | null {
  const now = Date.now();
  // 先找出候选（ priority 高、runAt 早优先）
  const [candidate] = db
    .select()
    .from(jobs)
    .where(and(eq(jobs.status, 'queued'), lt(jobs.runAt, now + 1)))
    .orderBy(desc(jobs.priority), asc(jobs.runAt), asc(jobs.id))
    .limit(1)
    .all();
  if (!candidate) return null;

  // 原子抢占：仅当仍是 queued 才能改成 running
  const claimed = db
    .update(jobs)
    .set({ status: 'running', lockedAt: now, updatedAt: now })
    .where(and(eq(jobs.id, candidate.id), eq(jobs.status, 'queued')))
    .returning()
    .all();
  if (claimed.length === 0) return null;
  return claimed[0];
}

/** 标记完成 */
export function completeJob(id: number) {
  db.update(jobs)
    .set({ status: 'done', updatedAt: Date.now(), lockedAt: null })
    .where(eq(jobs.id, id))
    .run();
}

/** 标记失败：未达最大次数则重新入队（指数退避），否则 failed */
export function failJob(id: number, error: string) {
  const job = db.select().from(jobs).where(eq(jobs.id, id)).get();
  if (!job) return;
  const attempts = job.attempts + 1;
  if (attempts < job.maxAttempts) {
    const backoff = Math.min(60_000, 1000 * 2 ** (attempts - 1));
    db.update(jobs)
      .set({
        status: 'queued',
        attempts,
        runAt: Date.now() + backoff,
        lockedAt: null,
        lastError: error.slice(0, 500),
        updatedAt: Date.now(),
      })
      .where(eq(jobs.id, id))
      .run();
  } else {
    db.update(jobs)
      .set({ status: 'failed', attempts, lockedAt: null, lastError: error.slice(0, 500), updatedAt: Date.now() })
      .where(eq(jobs.id, id))
      .run();
  }
}

/** 超时回收：running 超过 5 分钟未完成的任务重新入队（Worker 崩溃兜底） */
export function reclaimStaleJobs(timeoutMs = 5 * 60_000): number {
  const cutoff = Date.now() - timeoutMs;
  const stale = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.status, 'running'), lt(jobs.lockedAt, cutoff)))
    .all();
  for (const row of stale) {
    db.update(jobs)
      .set({ status: 'queued', lockedAt: null, runAt: Date.now(), updatedAt: Date.now() })
      .where(eq(jobs.id, row.id))
      .run();
  }
  return stale.length;
}

/** 队列统计 */
export function queueStats() {
  const rows = db
    .select({ status: jobs.status, count: sql<number>`count(*)` })
    .from(jobs)
    .groupBy(jobs.status)
    .all();
  const out: Record<string, number> = { queued: 0, running: 0, done: 0, failed: 0 };
  for (const r of rows) out[r.status] = Number(r.count);
  return out;
}

/** 清理已完成/失败的历史任务，保留最近 N 条 */
export function pruneJobs(keep = 5000): number {
  const ids = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(or(eq(jobs.status, 'done'), eq(jobs.status, 'failed')))
    .orderBy(desc(jobs.id))
    .all();
  const toDelete = ids.slice(keep).map((r) => r.id);
  for (let i = 0; i < toDelete.length; i += 200) {
    const batch = toDelete.slice(i, i + 200);
    for (const id of batch) db.delete(jobs).where(eq(jobs.id, id)).run();
  }
  return toDelete.length;
}

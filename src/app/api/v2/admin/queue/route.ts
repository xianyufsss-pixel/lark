import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { jobs } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { enqueue, queueStats, reclaimStaleJobs } from '@/lib/queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 队列概览：各状态数量 + 最近任务 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);
  const stats = queueStats();
  const recent = db
    .select({
      id: jobs.id, type: jobs.type, status: jobs.status,
      attempts: jobs.attempts, lastError: jobs.lastError,
      createdAt: jobs.createdAt, updatedAt: jobs.updatedAt,
    })
    .from(jobs)
    .orderBy(desc(jobs.id))
    .limit(30)
    .all();
  return apiOk({ stats, recent });
}

/** 手动入队 / 回收超时任务 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === 'reclaim') {
    const n = reclaimStaleJobs();
    return apiOk({ reclaimed: n });
  }
  const type = String(body.type || '').trim().slice(0, 60);
  if (!type) return apiError('缺少任务类型', 422);
  const id = enqueue(type, {
    payload: (body.payload && typeof body.payload === 'object' ? body.payload : {}) as Record<string, unknown>,
    priority: Number(body.priority) || 0,
    delayMs: Number(body.delayMs) || 0,
  });
  return apiOk({ id });
}

/** 删除指定任务 */
export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少 id', 422);
  db.delete(jobs).where(eq(jobs.id, id)).run();
  return apiOk({ id, deleted: true });
}

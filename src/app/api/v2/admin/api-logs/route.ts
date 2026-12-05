import { NextRequest } from 'next/server';
import { desc, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { apiLogs } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);

  const rows = await db.select().from(apiLogs).orderBy(desc(apiLogs.createdAt)).limit(100);
  const [stats] = await db
    .select({
      total: sql<number>`count(*)`,
      errors: sql<number>`sum(case when ${apiLogs.status} >= 400 then 1 else 0 end)`,
    })
    .from(apiLogs);

  const byPath = new Map<string, number>();
  for (const r of rows) byPath.set(r.path, (byPath.get(r.path) ?? 0) + 1);

  return apiOk({
    data: rows.map((r) => ({
      id: r.id, user_id: r.userId, method: r.method, path: r.path,
      status: r.status, ip: r.ip, created_at: r.createdAt,
    })),
    stats: { total: Number(stats?.total ?? 0), errors: Number(stats?.errors ?? 0) },
    top_paths: [...byPath.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([path, count]) => ({ path, count })),
  });
}

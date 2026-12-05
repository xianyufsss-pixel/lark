import { NextRequest } from 'next/server';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tickets, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);
  const rows = await db.select().from(tickets).orderBy(desc(tickets.updatedAt)).limit(100);
  const ids = [...new Set(rows.map((r) => r.userId))];
  const userRows = ids.length ? await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, ids)) : [];
  const map = new Map(userRows.map((u) => [u.id, u]));
  return apiOk({ data: rows.map((t) => ({ ...t, user: map.get(t.userId) ?? null })) });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as { id?: number; status?: string };
  const id = Number(body.id);
  if (!id) return apiError('缺少 id', 422);
  const status = ['open', 'pending', 'closed'].includes(String(body.status)) ? String(body.status) : 'closed';
  await db.update(tickets).set({ status, updatedAt: Date.now() }).where(eq(tickets.id, id));
  return apiOk({ id, status });
}

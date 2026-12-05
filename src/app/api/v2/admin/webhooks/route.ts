import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { webhooks, webhookLogs } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);
  const rows = await db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
  const logs = await db.select().from(webhookLogs).orderBy(desc(webhookLogs.createdAt)).limit(30);
  return apiOk({
    data: rows.map((w) => ({
      id: w.id,
      url: w.url,
      events: w.events,
      enabled: !!w.enabled,
      has_secret: !!w.secret,
      last_status: w.lastStatus,
      last_at: w.lastAt,
    })),
    logs: logs.map((l) => ({
      id: l.id, webhook_id: l.webhookId, event: l.event,
      status: l.status, error: l.error, created_at: l.createdAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as { url?: string; events?: string; secret?: string };
  const url = String(body.url ?? '').trim();
  if (!/^https?:\/\//i.test(url)) return apiError('请填写有效的 http(s) 地址', 422);
  const [created] = await db
    .insert(webhooks)
    .values({
      url,
      secret: String(body.secret ?? '').trim(),
      events: String(body.events ?? '*').trim() || '*',
      enabled: 1,
      createdAt: Date.now(),
    })
    .returning();
  return apiOk({ id: created.id });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少 id', 422);
  await db.delete(webhookLogs).where(eq(webhookLogs.webhookId, id));
  await db.delete(webhooks).where(eq(webhooks.id, id));
  return apiOk({ id, deleted: true });
}

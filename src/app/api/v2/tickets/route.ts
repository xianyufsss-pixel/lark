import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tickets, ticketMessages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const rows = await db
    .select()
    .from(tickets)
    .where(eq(tickets.userId, auth.user.id))
    .orderBy(desc(tickets.updatedAt));
  return apiOk({ data: rows });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const body = (await req.json().catch(() => ({}))) as { subject?: string; message?: string };
  const subject = String(body.subject ?? '').trim();
  const message = String(body.message ?? '').trim();
  if (!subject) return apiError('请填写工单主题', 422);
  if (!message) return apiError('请填写工单内容', 422);

  const now = Date.now();
  const [ticket] = await db
    .insert(tickets)
    .values({ userId: auth.user.id, subject: subject.slice(0, 120), status: 'open', createdAt: now, updatedAt: now })
    .returning();
  await db.insert(ticketMessages).values({
    ticketId: ticket.id,
    userId: auth.user.id,
    isAdmin: 0,
    body: message.slice(0, 4000),
    createdAt: now,
  });
  return apiOk({ id: ticket.id });
}

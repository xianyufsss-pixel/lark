import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tickets, ticketMessages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const id = Number((await ctx.params).id);
  const body = (await req.json().catch(() => ({}))) as { message?: string };
  const message = String(body.message ?? '').trim();
  if (!message) return apiError('请填写回复内容', 422);

  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, id)).limit(1);
  if (!ticket) return apiError('工单不存在', 404);
  if (ticket.userId !== auth.user.id && !auth.user.isAdmin) return apiError('无权回复', 403);
  if (ticket.status === 'closed') return apiError('工单已关闭', 422);

  const now = Date.now();
  await db.insert(ticketMessages).values({
    ticketId: id,
    userId: auth.user.id,
    isAdmin: auth.user.isAdmin ? 1 : 0,
    body: message.slice(0, 4000),
    createdAt: now,
  });
  await db.update(tickets).set({ updatedAt: now, status: 'pending' }).where(eq(tickets.id, id));
  return apiOk({ id });
}

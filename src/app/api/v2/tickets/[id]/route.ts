import { NextRequest } from 'next/server';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tickets, ticketMessages, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const id = Number((await ctx.params).id);
  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, id)).limit(1);
  if (!ticket) return apiError('工单不存在', 404);
  if (ticket.userId !== auth.user.id && !auth.user.isAdmin) return apiError('无权查看', 403);

  const msgs = await db
    .select({
      id: ticketMessages.id,
      body: ticketMessages.body,
      is_admin: ticketMessages.isAdmin,
      created_at: ticketMessages.createdAt,
      user_name: users.name,
    })
    .from(ticketMessages)
    .leftJoin(users, eq(ticketMessages.userId, users.id))
    .where(eq(ticketMessages.ticketId, id))
    .orderBy(asc(ticketMessages.id));

  return apiOk({ ticket, messages: msgs });
}

import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tokens } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const { id } = await ctx.params;

  const [deleted] = await db
    .delete(tokens)
    .where(and(eq(tokens.id, Number(id)), eq(tokens.userId, auth.user.id)))
    .returning();

  if (!deleted) return apiError('令牌不存在', 404);
  return apiOk({ id: deleted.id, revoked: true });
}

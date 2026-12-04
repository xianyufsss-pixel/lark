import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { hashPassword } from '@/lib/crypto';
import { apiError, apiOk } from '@/lib/utils';
import { consumeResetToken } from '@/lib/email-auth';
import { logAction } from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { token?: string; password?: string };
  const token = body.token?.trim();
  const password = body.password ?? '';

  if (!token) return apiError('链接无效，请重新申请', 422);
  if (password.length < 8) return apiError('密码至少 8 位', 422);

  const userId = await consumeResetToken(token);
  if (!userId) return apiError('链接已失效，请重新申请', 410);

  await db.update(users).set({ password: hashPassword(password) }).where(eq(users.id, userId));
  logAction({ userId, action: 'auth.reset_done', req });
  return apiOk({ reset: true });
}

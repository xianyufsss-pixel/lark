import { NextRequest } from 'next/server';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { consumeCode } from '@/lib/email-auth';
import { logAction } from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as { email?: string; code?: string };
  const email = body.email?.trim().toLowerCase();
  const code = (body.code ?? '').trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return apiError('请输入有效的邮箱', 422);
  if (email === auth.user.email) return apiError('新邮箱与当前邮箱相同', 422);
  if (!code) return apiError('请填写验证码', 422);

  const [taken] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), ne(users.id, auth.user.id)))
    .limit(1);
  if (taken) return apiError('该邮箱已被其他账号使用', 409);

  if (!(await consumeCode(email, code))) return apiError('验证码不正确或已过期', 422);

  await db.update(users).set({ email }).where(eq(users.id, auth.user.id));
  logAction({ userId: auth.user.id, action: 'user.email_change', target: email, req });
  return apiOk({ email });
}

import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { createSessionCookie } from '@/lib/auth';
import { verifyPassword } from '@/lib/crypto';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? '';

  if (!email || !password) return apiError('请输入邮箱和密码', 422);

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !verifyPassword(password, user.password)) {
    return apiError('邮箱或密码不正确', 401);
  }
  if (user.status !== 'active') return apiError('账号已被停用', 403);
  if (user.isGuest) return apiError('邮箱或密码不正确', 401);

  db.update(users).set({ lastLoginAt: Date.now() }).where(eq(users.id, user.id)).run();

  const res = apiOk({
    id: user.id,
    email: user.email,
    name: user.name,
    is_admin: !!user.isAdmin,
  });

  const cookie = createSessionCookie(user.id);
  res.cookies.set(cookie);
  return res;
}

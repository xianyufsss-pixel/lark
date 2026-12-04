import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { roleGroups, users } from '@/lib/db/schema';
import { createSessionCookie } from '@/lib/auth';
import { hashPassword } from '@/lib/crypto';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';

import { getAllSettings, getSiteConfig } from '@/lib/settings';
import { consumeCode } from '@/lib/email-auth';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const site = await getSiteConfig();
  if (!site.allowRegister) return apiError('本站未开放注册，请联系管理员开通账号', 403);

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
    name?: string;
    code?: string;
  };

  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? '';
  const name = body.name?.trim() || email?.split('@')[0] || '用户';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return apiError('请输入有效的邮箱', 422);
  if (password.length < 8) return apiError('密码至少 8 位', 422);

  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (exists) return apiError('该邮箱已注册', 409);

  // 开启邮箱验证时，必须先收到发到这个邮箱的验证码
  const map = await getAllSettings();
  if (map.email_verify === '1') {
    const code = (body.code ?? '').trim();
    if (!code) return apiError('请填写邮箱验证码', 422);
    if (!(await consumeCode(email, code))) return apiError('验证码不正确或已过期', 422);
  }

  const [defaultGroup] = await db
    .select()
    .from(roleGroups)
    .where(eq(roleGroups.id, site.defaultRoleGroupId))
    .limit(1);

  const [created] = await db
    .insert(users)
    .values({
      email,
      password: hashPassword(password),
      name,
      roleGroupId: defaultGroup?.id ?? 1,
      capacityUsed: 0,
      isAdmin: 0,
      status: 'active',
      createdAt: Date.now(),
    })
    .returning();

  logAction({ userId: created.id, action: 'auth.register', target: created.email, req });

  const res = apiOk({ id: created.id, email: created.email, name: created.name, is_admin: false });
  res.cookies.set(createSessionCookie(created.id));
  return res;
}

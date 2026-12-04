import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { roleGroups, users } from '@/lib/db/schema';
import { createSessionCookie } from '@/lib/auth';
import { hashPassword } from '@/lib/crypto';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';

import { getSiteConfig } from '@/lib/settings';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const site = await getSiteConfig();
  if (!site.allowRegister) return apiError('本站未开放注册，请联系管理员开通账号', 403);

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
    name?: string;
  };

  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? '';
  const name = body.name?.trim() || email?.split('@')[0] || '用户';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return apiError('请输入有效的邮箱', 422);
  if (password.length < 6) return apiError('密码至少 6 位', 422);

  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (exists) return apiError('该邮箱已注册', 409);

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

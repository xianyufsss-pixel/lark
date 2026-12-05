import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { inviteCodes, roleGroups, users } from '@/lib/db/schema';
import { createSessionCookie } from '@/lib/auth';
import { hashPassword } from '@/lib/crypto';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';

import { getAllSettings, getSiteConfig } from '@/lib/settings';
import { consumeCode } from '@/lib/email-auth';
import { triggerWebhook } from '@/lib/webhook';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const site = await getSiteConfig();
  const map = await getAllSettings();

  // 单用户模式：站点仅供一人使用，拒绝一切注册
  if (map.single_user_mode === '1') {
    return apiError('本站为单用户模式，未开放注册', 403);
  }
  if (!site.allowRegister) return apiError('本站未开放注册，请联系管理员开通账号', 403);

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
    name?: string;
    code?: string;
    invite?: string;
  };

  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? '';
  const name = body.name?.trim() || email?.split('@')[0] || '用户';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return apiError('请输入有效的邮箱', 422);
  if (password.length < 8) return apiError('密码至少 8 位', 422);

  // 邮箱后缀黑名单（拦截临时邮箱等）
  const blacklist = (map.email_domain_blacklist || '')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  if (blacklist.length) {
    const domain = email.split('@')[1];
    if (blacklist.some((b) => domain === b || domain.endsWith(`.${b}`))) {
      return apiError('不支持该邮箱域名的注册', 422);
    }
  }

  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (exists) return apiError('该邮箱已注册', 409);

  // 邀请码校验（开启邀请制时必填、一码一用）
  let consumedInvite: number | null = null;
  if (map.invite_enabled === '1') {
    const invite = (body.invite ?? '').trim();
    if (!invite) return apiError('注册需要邀请码', 422);
    const [inviteRow] = await db
      .select()
      .from(inviteCodes)
      .where(and(eq(inviteCodes.code, invite.toUpperCase()), eq(inviteCodes.enabled, 1)))
      .limit(1);
    if (!inviteRow) return apiError('邀请码无效', 422);
    if (inviteRow.expiresAt && inviteRow.expiresAt < Date.now()) return apiError('邀请码已过期', 422);
    if (inviteRow.usedBy) return apiError('邀请码已被使用', 422);
    consumedInvite = inviteRow.id;
  }

  // 开启邮箱验证时，必须先收到发到这个邮箱的验证码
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

  if (consumedInvite) {
    await db
      .update(inviteCodes)
      .set({ usedBy: created.id, usedAt: Date.now() })
      .where(eq(inviteCodes.id, consumedInvite));
  }

  logAction({ userId: created.id, action: 'auth.register', target: created.email, req });
  triggerWebhook('user.registered', { user_id: created.id, email: created.email, name: created.name });

  const res = apiOk({ id: created.id, email: created.email, name: created.name, is_admin: false });
  res.cookies.set(createSessionCookie(created.id));
  return res;
}

import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { oauthAccounts, roleGroups, users } from '@/lib/db/schema';
import { createSessionCookie } from '@/lib/auth';
import { hashPassword, randomToken } from '@/lib/crypto';
import { getOAuthConfig, fetchOAuthUser, type OAuthProvider } from '@/lib/oauth';
import { logAction } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATE_COOKIE = 'lark_oauth_state';

/** 回调成功后跳到这个页面，由客户端完成登录态展示 */
function redirectWithError(msg: string) {
  return NextResponse.redirect(`/login?oauth_error=${encodeURIComponent(msg)}`);
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const provider = String(sp.get('provider') ?? '') as OAuthProvider;
  const code = sp.get('code') ?? '';
  const state = sp.get('state') ?? '';
  const saved = req.cookies.get(STATE_COOKIE)?.value ?? '';

  if (!['github', 'qq', 'oidc', 'agg'].includes(provider)) return redirectWithError('不支持的登录方式');
  if (!code) return redirectWithError('授权已取消');
  if (!saved || saved !== `${provider}:${state}`) return redirectWithError('授权校验失败，请重试');

  const cfg = await getOAuthConfig(provider);
  if (!cfg) return redirectWithError('登录方式未配置');

  let profile;
  try {
    profile = await fetchOAuthUser(provider, cfg, code);
  } catch {
    return redirectWithError('获取账号信息失败');
  }
  if (!profile?.uid) return redirectWithError('无法获取账号标识');

  // 1) 已绑定的外部账号
  const [bound] = await db
    .select()
    .from(oauthAccounts)
    .where(and(eq(oauthAccounts.provider, provider), eq(oauthAccounts.providerUid, profile.uid)))
    .limit(1);
  if (bound) {
    const [user] = await db.select().from(users).where(eq(users.id, bound.userId)).limit(1);
    if (user && user.status === 'active' && !user.isGuest) {
      const res = NextResponse.redirect('/dashboard');
      res.cookies.set(createSessionCookie(user.id));
      res.cookies.set({ name: STATE_COOKIE, value: '', path: '/', maxAge: 0 });
      db.update(users).set({ lastLoginAt: Date.now() }).where(eq(users.id, user.id)).run();
      return res;
    }
  }

  // 2) 同邮箱已有账号：直接绑定
  const email = profile.email.toLowerCase();
  let userId: number;
  const [byEmail] = email
    ? await db.select().from(users).where(eq(users.email, email)).limit(1)
    : [];

  if (byEmail && !byEmail.isGuest && byEmail.status === 'active') {
    userId = byEmail.id;
  } else {
    // 3) 新建账号
    const [group] = await db.select().from(roleGroups).where(eq(roleGroups.isDefault, 1)).limit(1);
    const safeEmail = email || `${provider}-${profile.uid}@oauth.local`;
    const existingEmail = await db.select({ id: users.id }).from(users).where(eq(users.email, safeEmail)).limit(1);
    if (existingEmail.length) return redirectWithError('邮箱已被占用，请先登录后在设置中绑定');
    const [created] = await db
      .insert(users)
      .values({
        email: safeEmail,
        password: hashPassword(randomToken(24)),
        name: profile.name || safeEmail.split('@')[0],
        roleGroupId: group?.id ?? 1,
        avatar: profile.avatar ?? null,
        status: 'active',
        createdAt: Date.now(),
      })
      .returning();
    userId = created.id;
    logAction({ userId, action: 'auth.oauth_register', target: safeEmail, req });
  }

  await db.insert(oauthAccounts).values({
    userId,
    provider,
    providerUid: profile.uid,
    email: email || '',
    createdAt: Date.now(),
  });

  const res = NextResponse.redirect('/dashboard');
  res.cookies.set(createSessionCookie(userId));
  res.cookies.set({ name: STATE_COOKIE, value: '', path: '/', maxAge: 0 });
  return res;
}

import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { createSessionCookie } from '@/lib/auth';
import { verifyPassword } from '@/lib/crypto';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';
import { clientIp } from '@/lib/utils';
import { isIpBlocked } from '@/lib/ipblock';
import { checkLock, clearFailures, recordFailure } from '@/lib/login-lock';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
    code?: string;
  };
  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? '';
  const ip = clientIp(req);

  if (isIpBlocked(ip)) return apiError('当前 IP 已被禁止访问', 403);

  if (!email || !password) return apiError('请输入邮箱和密码', 422);

  const lockKey = `${ip}:${email}`;
  const lock = checkLock(lockKey);
  if (lock.locked) return apiError(`尝试次数过多，请 ${Math.ceil((lock.remainingSec ?? 0) / 60)} 分钟后再试`, 429);

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !verifyPassword(password, user.password) || user.isGuest) {
    const result = recordFailure(lockKey);
    logAction({ action: 'auth.login_failed', target: email, req });
    if (result.locked) return apiError('连续失败次数过多，账号已临时锁定 15 分钟', 429);
    return apiError('邮箱或密码不正确', 401);
  }
  if (user.status !== 'active') {
    logAction({ userId: user.id, action: 'auth.login_failed', target: `${email}（已停用）`, req });
    return apiError('账号已被停用', 403);
  }

  // 开了两步验证的账号，密码通过后还要验证动态码
  if (user.totpSecret) {
    const code = String(body.code ?? '').trim();
    if (!code) {
      return Response.json(
        { status: 'totp_required', message: '请输入两步验证码', data: { need_totp: true } },
        { status: 200 },
      );
    }
    const { verifyTotp, hashBackupCode } = await import('@/lib/totp');
    const isTotp = /^\d{6}$/.test(code) && verifyTotp(user.totpSecret, code);
    let usedBackup = false;
    if (!isTotp) {
      // 尝试一次性备用码
      const hashed = hashBackupCode(code);
      const backups = user.totpBackup ? (JSON.parse(user.totpBackup) as string[]) : [];
      const idx = backups.indexOf(hashed);
      if (idx >= 0) {
        backups.splice(idx, 1);
        db.update(users)
          .set({ totpBackup: backups.length ? JSON.stringify(backups) : null })
          .where(eq(users.id, user.id))
          .run();
        usedBackup = true;
      }
    }
    if (!isTotp && !usedBackup) {
      logAction({ userId: user.id, action: 'auth.2fa_failed', target: email, req });
      return apiError('两步验证码不正确', 401);
    }
    if (usedBackup) {
      logAction({ userId: user.id, action: 'auth.2fa_backup_used', target: email, req });
    }
  }

  clearFailures(lockKey);
  db.update(users).set({ lastLoginAt: Date.now() }).where(eq(users.id, user.id)).run();
  logAction({ userId: user.id, action: 'auth.login', target: email, req });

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

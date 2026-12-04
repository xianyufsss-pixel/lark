import { NextRequest } from 'next/server';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '@/lib/db';
import { emailTokens, users } from '@/lib/db/schema';
import { apiError, apiOk, clientIp } from '@/lib/utils';
import { isMailReady } from '@/lib/mailer';
import { sendCode } from '@/lib/email-auth';
import { countRecent, logAction } from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; purpose?: string };
  const email = body.email?.trim().toLowerCase();
  const purpose = body.purpose === 'change' ? 'change' : 'register';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return apiError('请输入有效的邮箱', 422);
  if (!(await isMailReady())) return apiError('站点尚未配置邮件服务', 503);

  const ip = clientIp(req);
  if (countRecent('auth.send_code', ip, Date.now() - 3600_000) >= 12) {
    return apiError('发送过于频繁，请一小时后再试', 429);
  }

  // 同一邮箱 60 秒内只能发一次
  const [recent] = await db
    .select({ id: emailTokens.id })
    .from(emailTokens)
    .where(and(eq(emailTokens.email, email), gt(emailTokens.createdAt, Date.now() - 60_000)))
    .limit(1);
  if (recent) return apiError('请 60 秒后再获取验证码', 429);

  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (purpose === 'register') {
    if (existing) return apiError('该邮箱已注册，直接登录即可', 409);
  } else if (existing && existing.id !== 0) {
    return apiError('该邮箱已被占用', 409);
  }

  try {
    await sendCode(email, purpose);
    logAction({ action: 'auth.send_code', target: email, req });
  } catch (err) {
    console.error('[send-code] 发送失败', err);
    return apiError('验证码发送失败，请检查邮件配置', 502);
  }

  return apiOk({ sent: true });
}

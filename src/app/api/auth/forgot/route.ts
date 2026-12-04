import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { apiError, apiOk, clientIp, requestOrigin } from '@/lib/utils';
import { isMailReady } from '@/lib/mailer';
import { sendResetMail } from '@/lib/email-auth';
import { countRecent, logAction } from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { email?: string };
  const email = body.email?.trim().toLowerCase();
  if (!email) return apiError('请输入邮箱', 422);

  // 同一 IP 每小时最多 5 次，防止被用来刷邮件
  const ip = clientIp(req);
  if (countRecent('auth.reset_request', ip, Date.now() - 3600_000) >= 5) {
    return apiError('请求过于频繁，请稍后再试', 429);
  }

  if (!(await isMailReady())) {
    return apiError('站点尚未配置邮件服务，请联系管理员重置密码', 503);
  }

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  // 无论邮箱是否存在都返回成功，避免被用来探测注册用户
  if (user && !user.isGuest && user.status === 'active') {
    try {
      await sendResetMail(user.id, email, requestOrigin(req));
      logAction({ userId: user.id, action: 'auth.reset_request', target: email, req });
    } catch (err) {
      console.error('[forgot] 发送失败', err);
      return apiError('邮件发送失败，请稍后重试', 502);
    }
  }

  return apiOk({ sent: true });
}

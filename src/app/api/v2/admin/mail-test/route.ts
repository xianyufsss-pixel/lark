import { NextRequest } from 'next/server';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { sendMail, testMail } from '@/lib/mailer';
import { getSiteConfig } from '@/lib/settings';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('需要管理员权限', 403);

  const body = (await req.json().catch(() => ({}))) as { to?: string };
  const to = (body.to ?? '').trim() || auth.user.email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return apiError('收件邮箱不合法', 422);

  const site = await getSiteConfig();
  try {
    await sendMail(to, `${site.siteName} 邮件配置测试`, testMail(site.siteName));
    return apiOk({ to });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '发送失败';
    return apiError(`发送失败：${msg}`, 502);
  }
}

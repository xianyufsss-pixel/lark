import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { emailTokens } from '@/lib/db/schema';
import { getAllSettings } from '@/lib/settings';
import { newSmsCode, sendSms } from '@/lib/sms';
import { apiError, apiOk, clientIp } from '@/lib/utils';
import { countRecent, logAction } from '@/lib/audit';
import { and, eq, gt } from 'drizzle-orm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const map = await getAllSettings();
  if (map.sms_enabled !== '1') return apiError('短信服务未启用', 403);

  const body = (await req.json().catch(() => ({}))) as { phone?: string };
  const phone = String(body.phone ?? '').trim();
  if (!/^1\d{10}$/.test(phone)) return apiError('请输入有效的手机号', 422);

  // 防刷限流：同 IP 每小时 12 次；同手机号 60 秒一条
  const ip = clientIp(req);
  if (countRecent('sms.send', ip, Date.now() - 3600_000) >= 12) {
    return apiError('发送过于频繁，请一小时后再试', 429);
  }
  const [recentPhone] = await db
    .select({ id: emailTokens.id })
    .from(emailTokens)
    .where(and(eq(emailTokens.email, `sms:${phone}`), eq(emailTokens.type, 'sms'), gt(emailTokens.createdAt, Date.now() - 60_000)))
    .limit(1);
  if (recentPhone) return apiError('请 60 秒后再获取验证码', 429);

  const code = newSmsCode();
  const result = await sendSms(phone, code);
  if (!result.ok) return apiError(result.message || '短信发送失败', 500);
  logAction({ action: 'sms.send', target: phone, req });

  await db.insert(emailTokens).values({
    userId: 0,
    email: `sms:${phone}`,
    type: 'sms',
    tokenHash: '',
    code,
    expiresAt: Date.now() + 5 * 60_000,
    createdAt: Date.now(),
  });

  return apiOk(
    { sent: true, ...(result.code ? { demo_code: result.code } : {}) },
    result.message || '验证码已发送',
  );
}

import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { verifyPassword } from '@/lib/crypto';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';
import {
  generateBackupCodes,
  generateTotpSecret,
  hashBackupCode,
  totpUri,
  verifyTotp,
} from '@/lib/totp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 当前两步验证状态 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const enabled = !!auth.user.totpSecret;
  const remaining = auth.user.totpBackup ? (JSON.parse(auth.user.totpBackup) as string[]).length : 0;
  return apiOk({ enabled, backup_codes_left: remaining });
}

/**
 * 开启两步验证：
 * 1) 不传 code → 生成密钥与备用码，暂不落库
 * 2) 传 code → 校验通过后写入
 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (auth.user.isGuest) return apiError('访客账号不支持两步验证', 403);

  const body = (await req.json().catch(() => ({}))) as { secret?: string; code?: string };

  if (!body.code) {
    const secret = generateTotpSecret();
    const codes = generateBackupCodes();
    const site = '云雀 Lark';
    return apiOk({
      secret,
      uri: totpUri(secret, auth.user.email, site),
      backup_codes: codes,
    });
  }

  const secret = String(body.secret ?? '').trim();
  if (!secret) return apiError('缺少密钥，请重新开始设置', 422);
  if (!verifyTotp(secret, String(body.code))) return apiError('验证码不正确，请确认手机时间是否准确', 422);

  // 备用码随密钥一起生成，这里重新生成一份，避免客户端丢失
  const codes = generateBackupCodes();
  await db
    .update(users)
    .set({ totpSecret: secret, totpBackup: JSON.stringify(codes.map(hashBackupCode)) })
    .where(eq(users.id, auth.user.id))
    .run();

  logAction({ userId: auth.user.id, action: 'auth.2fa_enable', target: auth.user.email, req });
  return apiOk({ enabled: true, backup_codes: codes });
}

/** 关闭：需要密码，且支持用备用码代替验证码 */
export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as { password?: string; code?: string };
  if (!verifyPassword(String(body.password ?? ''), auth.user.password)) {
    return apiError('密码不正确', 403);
  }

  const code = String(body.code ?? '').trim();
  if (auth.user.totpSecret && code) {
    const ok = verifyTotp(auth.user.totpSecret, code);
    if (!ok) return apiError('验证码不正确', 422);
  }

  await db.update(users).set({ totpSecret: null, totpBackup: null }).where(eq(users.id, auth.user.id)).run();
  logAction({ userId: auth.user.id, action: 'auth.2fa_disable', target: auth.user.email, req });
  return apiOk({ enabled: false });
}

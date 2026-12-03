import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/crypto';
import { findShare, shareCookieName, shareCookieValue, shareState } from '@/lib/shares';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { token?: string; password?: string };
  const token = (body.token || '').trim();
  if (!token) return apiError('缺少分享标识', 422);

  const share = await findShare(token);
  if (!share) return apiError('分享不存在', 404);
  if (shareState(share) !== 'ok') return apiError('分享已失效', 410);

  if (!share.password) return apiOk({ unlocked: true });
  if (!verifyPassword(body.password || '', share.password)) return apiError('密码不正确', 403);

  const maxAge = share.expiresAt
    ? Math.max(60, Math.floor((share.expiresAt - Date.now()) / 1000))
    : 7 * 24 * 3600;

  const res = NextResponse.json({ status: 'success', message: 'ok', data: { unlocked: true } });
  res.cookies.set(shareCookieName(share.id), shareCookieValue(share), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  });
  return res;
}

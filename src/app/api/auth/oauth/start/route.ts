import { NextRequest } from 'next/server';
import { apiError, apiOk } from '@/lib/utils';
import { buildAuthorizeUrl, getOAuthConfig, newState, type OAuthProvider } from '@/lib/oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATE_COOKIE = 'lark_oauth_state';

export async function GET(req: NextRequest) {
  const provider = String(req.nextUrl.searchParams.get('provider') ?? '') as OAuthProvider;
  if (!['github', 'qq', 'oidc', 'agg'].includes(provider)) return apiError('不支持的登录方式', 422);

  const cfg = await getOAuthConfig(provider);
  if (!cfg) return apiError('该登录方式尚未配置或已关闭', 403);

  const state = newState();
  const res = apiOk({ url: buildAuthorizeUrl(cfg, provider, state) });
  res.cookies.set({
    name: STATE_COOKIE,
    value: `${provider}:${state}`,
    path: '/',
    maxAge: 600,
    httpOnly: true,
    sameSite: 'lax',
  });
  return res;
}

import crypto from 'node:crypto';
import { getAllSettings } from './settings';
import { decryptJSON } from './crypto';

export type OAuthProvider = 'github' | 'qq' | 'oidc' | 'agg';

export type OAuthCfg = {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  userUrl: string;
  scope: string;
};

function baseUrl() {
  return process.env.PUBLIC_URL || process.env.NEXT_PUBLIC_SITE_URL || '';
}

export function callbackUrl(provider: OAuthProvider) {
  const base = typeof window === 'undefined' ? baseUrl() : window.location.origin;
  return `${base}/api/auth/oauth/callback?provider=${provider}`;
}

export async function getOAuthConfig(provider: OAuthProvider): Promise<OAuthCfg | null> {
  const map = await getAllSettings();
  const prefix = `oauth_${provider}_`;
  if (map[`${prefix}enabled`] !== '1') return null;
  const clientId = map[`${prefix}id`] || '';
  let clientSecret = map[`${prefix}secret`] || '';
  if (clientSecret.startsWith('v1.')) {
    try { clientSecret = decryptJSON<{ secret?: string }>(clientSecret).secret || ''; } catch { /* ignore */ }
  }
  if (!clientId || !clientSecret) return null;

  if (provider === 'github') {
    return {
      enabled: true,
      clientId,
      clientSecret,
      authorizeUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      userUrl: 'https://api.github.com/user',
      scope: 'read:user user:email',
    };
  }
  if (provider === 'qq') {
    return {
      enabled: true,
      clientId,
      clientSecret,
      authorizeUrl: 'https://graph.qq.com/oauth2.0/authorize',
      tokenUrl: 'https://graph.qq.com/oauth2.0/token',
      userUrl: 'https://graph.qq.com/user/get_user_info',
      scope: 'get_user_info',
    };
  }
  if (provider === 'agg') {
    // 聚合登录（如 iconfont/yurun 等开放平台）：统一网关，用 type 区分微信/支付宝/微博
    const gateway = (map.oauth_agg_gateway || '').replace(/\/+$/, '');
    if (!gateway) return null;
    const platform = map.oauth_agg_platform || 'weixin';
    return {
      enabled: true,
      clientId,
      clientSecret,
      authorizeUrl: `${gateway}/connect.php`,
      tokenUrl: `${gateway}/connect.php`,
      userUrl: `${gateway}/connect.php`,
      scope: platform,
    };
  }
  // 通用 OIDC：从 issuer -discovery 拿端点；这里用可配置的固定 URL 简化
  const issuer = (map.oauth_oidc_issuer || '').replace(/\/+$/, '');
  if (!issuer) return null;
  return {
    enabled: true,
    clientId,
    clientSecret,
    authorizeUrl: `${issuer}/authorize`,
    tokenUrl: `${issuer}/token`,
    userUrl: `${issuer}/userinfo`,
    scope: 'openid profile email',
  };
}

/** 生成授权跳转 URL 与 state（state 存 cookie 校验） */
export function buildAuthorizeUrl(cfg: OAuthCfg, provider: OAuthProvider, state: string) {
  const url = new URL(cfg.authorizeUrl);
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', callbackUrl(provider));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', cfg.scope);
  url.searchParams.set('state', state);
  if (provider === 'agg') {
    // 聚合登录：appid + type（weixin/alipay/weibo/qq）+ 回调地址
    url.searchParams.set('appid', cfg.clientId);
    url.searchParams.set('type', cfg.scope);
    url.searchParams.delete('client_id');
    url.searchParams.delete('scope');
    url.searchParams.set('redirect_uri', callbackUrl(provider));
  }
  return url.toString();
}

export function newState() {
  return crypto.randomBytes(16).toString('hex');
}

export type OAuthUser = { uid: string; email: string; name: string; avatar?: string };

/** 用 code 换取用户信息 */
export async function fetchOAuthUser(
  provider: OAuthProvider,
  cfg: OAuthCfg,
  code: string,
): Promise<OAuthUser | null> {
  const tokenRes = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: callbackUrl(provider),
    }).toString(),
  });
  const tokenJson = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
  const token = tokenJson?.access_token;
  if (!token) return null;

  const userRes = await fetch(cfg.userUrl, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'User-Agent': 'lark-oauth',
    },
  });
  const u = (await userRes.json().catch(() => null)) as Record<string, unknown> | null;
  if (!u) return null;

  if (provider === 'github') {
    const email = String(u.email ?? '');
    let resolved = email;
    if (!resolved) {
      const emails = await fetch('https://api.github.com/user/emails', {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'lark-oauth' },
      })
        .then((r) => r.json())
        .catch(() => []);
      const primary = (emails as { email: string; primary: boolean }[]).find((e) => e.primary);
      resolved = primary?.email ?? (emails as { email: string }[])[0]?.email ?? '';
    }
    return {
      uid: String(u.id),
      email: resolved,
      name: String(u.name ?? u.login ?? '用户'),
      avatar: typeof u.avatar_url === 'string' ? u.avatar_url : undefined,
    };
  }
  if (provider === 'agg') {
    // 聚合登录回调：token 接口用 act=token 换 openid，用户信息在 user 接口
    const tokenRes2 = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        act: 'token', appid: cfg.clientId, appkey: cfg.clientSecret, code,
      }).toString(),
    });
    const t2 = (await tokenRes2.json().catch(() => null)) as {
      openid?: string; unionid?: string; nickname?: string; faceimg?: string;
      userinfo?: { nickname?: string; faceimg?: string; openid?: string };
    } | null;
    const info = t2?.userinfo || t2;
    const openid = String(t2?.openid || t2?.unionid || info?.openid || '');
    return {
      uid: openid || String(u.sub ?? u.openid ?? ''),
      email: `${openid || 'agg'}@${cfg.scope}.oauth.local`,
      name: String(info?.nickname ?? u.nickname ?? u.name ?? `${cfg.scope}用户`),
      avatar: typeof (info?.faceimg ?? u.faceimg) === 'string' ? String(info?.faceimg ?? u.faceimg) : undefined,
    };
  }
  if (provider === 'qq') {
    // QQ 用 openid 接口，邮箱通常拿不到，用占位
    const openIdRes = await fetch(
      `https://graph.qq.com/oauth2.0/me?access_token=${encodeURIComponent(token)}`,
    ).then((r) => r.text());
    const match = openIdRes.match(/"openid":"([^"]+)"/);
    const openid = match?.[1] ?? String(u.openid ?? '');
    return {
      uid: openid,
      email: `${openid}@qq.oauth.local`,
      name: String(u.nickname ?? 'QQ用户'),
      avatar: typeof u.figureurl_qq_2 === 'string' ? u.figureurl_qq_2 : undefined,
    };
  }
  return {
    uid: String(u.sub ?? u.id ?? ''),
    email: String(u.email ?? ''),
    name: String(u.name ?? u.preferred_username ?? '用户'),
    avatar: typeof u.picture === 'string' ? u.picture : undefined,
  };
}

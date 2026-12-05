import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { getAllSettings, getSiteConfig } from '@/lib/settings';
import { getLang } from '@/lib/i18n';
import { authDict } from '@/lib/i18n-shared';
import { LoginForm } from '@/components/LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ oauth_error?: string }>;
}) {
  const user = await getSessionUser();
  if (user) redirect('/dashboard');

  const site = await getSiteConfig();
  const map = await getAllSettings();
  const lang = await getLang();
  const oauth = (['github', 'qq', 'oidc', 'agg'] as const)
    .filter((p) => map[`oauth_${p}_enabled`] === '1')
    .map((p) => ({ provider: p, label: p === 'github' ? 'GitHub' : p === 'qq' ? 'QQ' : p === 'agg' ? (map.oauth_agg_platform === 'weibo' ? '微博登录' : map.oauth_agg_platform === 'alipay' ? '支付宝登录' : map.oauth_agg_platform === 'qq' ? 'QQ登录' : '微信登录') : map.oauth_oidc_issuer ? 'OIDC' : 'SSO' }));
  const sp = await searchParams;
  const singleUser = map.single_user_mode === '1';
  const allowRegister = site.allowRegister && !singleUser;

  return (
    <LoginForm
      siteName={site.siteName}
      siteDescription={site.siteDescription}
      allowRegister={allowRegister}
      emailVerify={map.email_verify === '1'}
      inviteEnabled={map.invite_enabled === '1'}
      lang={lang}
      a={authDict[lang]}
      oauth={oauth}
      oauthError={sp.oauth_error || ''}
    />
  );
}

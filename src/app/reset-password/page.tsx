import { getSiteConfig } from '@/lib/settings';
import { getLang } from '@/lib/i18n';
import { authDict } from '@/lib/i18n-shared';
import { ResetForm } from '@/components/auth/AuthForms';

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const site = await getSiteConfig();
  const lang = await getLang();
  const sp = await searchParams;
  return <ResetForm siteName={site.siteName} token={sp.token ?? ''} lang={lang} a={authDict[lang]} />;
}

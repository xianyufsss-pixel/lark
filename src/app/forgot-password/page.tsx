import { getSiteConfig } from '@/lib/settings';
import { getLang } from '@/lib/i18n';
import { authDict } from '@/lib/i18n-shared';
import { ForgotForm } from '@/components/auth/AuthForms';

export const dynamic = 'force-dynamic';

export default async function ForgotPasswordPage() {
  const site = await getSiteConfig();
  const lang = await getLang();
  return <ForgotForm siteName={site.siteName} lang={lang} a={authDict[lang]} />;
}

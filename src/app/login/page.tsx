import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { getAllSettings, getSiteConfig } from '@/lib/settings';
import { LoginForm } from '@/components/LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect('/dashboard');

  const site = await getSiteConfig();
  const map = await getAllSettings();

  return (
    <LoginForm
      siteName={site.siteName}
      siteDescription={site.siteDescription}
      allowRegister={site.allowRegister}
      emailVerify={map.email_verify === '1'}
    />
  );
}

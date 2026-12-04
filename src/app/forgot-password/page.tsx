import { getSiteConfig } from '@/lib/settings';
import { ForgotForm } from '@/components/auth/AuthForms';

export const dynamic = 'force-dynamic';

export default async function ForgotPasswordPage() {
  const site = await getSiteConfig();
  return <ForgotForm siteName={site.siteName} />;
}

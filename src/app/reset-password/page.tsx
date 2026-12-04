import { getSiteConfig } from '@/lib/settings';
import { ResetForm } from '@/components/auth/AuthForms';

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const site = await getSiteConfig();
  const sp = await searchParams;
  return <ResetForm siteName={site.siteName} token={sp.token ?? ''} />;
}

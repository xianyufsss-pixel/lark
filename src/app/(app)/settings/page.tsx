import { getSessionUser } from '@/lib/auth';
import { SettingsView } from '@/components/SettingsView';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const user = await getSessionUser();
  return <SettingsView isAdmin={!!user?.isAdmin} />;
}

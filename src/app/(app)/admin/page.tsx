import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { AdminView } from '@/components/AdminView';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user?.isAdmin) redirect('/dashboard');
  return <AdminView currentUserId={user.id} />;
}

import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { loadAlbums, loadProfile } from '@/lib/queries';
import { WorkspaceProvider } from '@/components/Workspace';
import { UploaderProvider } from '@/components/Uploader';
import { AppShell } from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const [profile, albums] = await Promise.all([loadProfile(user), loadAlbums(user.id)]);

  return (
    <WorkspaceProvider initialProfile={profile} initialAlbums={albums}>
      <UploaderProvider>
        <Suspense fallback={null}>
          <AppShell user={{ id: user.id, name: user.name, email: user.email, isAdmin: !!user.isAdmin }}>
            {children}
          </AppShell>
        </Suspense>
      </UploaderProvider>
    </WorkspaceProvider>
  );
}

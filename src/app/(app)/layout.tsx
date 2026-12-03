import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { DEMO_MODE, getSessionUser } from '@/lib/auth';
import { loadAlbums, loadProfile } from '@/lib/queries';
import { getSiteConfig } from '@/lib/settings';
import { WorkspaceProvider } from '@/components/Workspace';
import { UploaderProvider } from '@/components/Uploader';
import { AppShell } from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const [profile, albums, site] = await Promise.all([
    loadProfile(user),
    loadAlbums(user.id),
    getSiteConfig(),
  ]);

  return (
    <WorkspaceProvider initialProfile={profile} initialAlbums={albums}>
      <UploaderProvider>
        <Suspense fallback={null}>
          <AppShell
            siteName={site.siteName}
            demo={DEMO_MODE}
            user={{ id: user.id, name: user.name, email: user.email, isAdmin: !!user.isAdmin }}
          >
            {children}
          </AppShell>
        </Suspense>
      </UploaderProvider>
    </WorkspaceProvider>
  );
}

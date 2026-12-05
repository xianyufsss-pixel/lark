import { getSessionUser } from '@/lib/auth';
import { getSiteConfig } from '@/lib/settings';
import { SiteHeader, SiteFooter } from '@/components/site/SiteHeader';
import { getI18n } from '@/lib/i18n';
import { MapView } from '@/components/MapView';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function MapPage() {
  const [user, site, i18n] = await Promise.all([getSessionUser(), getSiteConfig(), getI18n()]);
  if (!user || user.isGuest) redirect('/login');
  return (
    <div className="min-h-dvh bg-canvas">
      <SiteHeader siteName={site.siteName} signedIn={!!user} exploreEnabled={site.exploreEnabled} notice={site.notice} lang={i18n.lang} />
      <MapView />
      <SiteFooter siteName={site.siteName} lang={i18n.lang} icp={site.appearance.icp} links={site.appearance.footerLinks} />
    </div>
  );
}

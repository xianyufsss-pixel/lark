import Link from 'next/link';
import { headers } from 'next/headers';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages } from '@/lib/db/schema';
import { storageUrl } from '@/lib/drivers';
import { getGuestConfig, guestUploadsToday, prepareGuest } from '@/lib/guest';
import { getSiteConfig } from '@/lib/settings';
import { getSessionUser } from '@/lib/auth';
import { clientIpFromHeaders } from '@/lib/utils';
import { SiteHeader, SiteFooter } from '@/components/site/SiteHeader';
import type { Notice } from '@/components/site/NoticeBar';
import { getI18n, type Lang } from '@/lib/i18n';
import { GuestUploader } from '@/components/GuestUploader';

export const dynamic = 'force-dynamic';

function Shell({
  siteName,
  signedIn,
  exploreEnabled,
  notice,
  lang,
  icp,
  links,
  children,
}: {
  siteName: string;
  signedIn: boolean;
  exploreEnabled: boolean;
  notice?: Notice | null;
  lang?: Lang;
  icp?: string;
  links?: { label: string; url: string }[];
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-canvas">
      <SiteHeader siteName={siteName} signedIn={signedIn} exploreEnabled={exploreEnabled} notice={notice} lang={lang} />
      <main className="mx-auto max-w-[1080px] px-5 py-9">{children}</main>
      <SiteFooter siteName={siteName} lang={lang} icp={icp} links={links} />
    </div>
  );
}

export default async function GuestUploadPage() {
  const site = await getSiteConfig();
  const { lang, t } = await getI18n();
  const config = await getGuestConfig();
  const viewer = await getSessionUser();

  if (!config.enabled) {
    return (
      <Shell
        siteName={site.siteName}
        signedIn={!!viewer}
        exploreEnabled={site.exploreEnabled}
        notice={site.notice}
        lang={lang}
        icp={site.appearance.icp}
        links={site.appearance.footerLinks}
      >
        <div className="mx-auto mt-20 max-w-[420px] text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f2f0ea] text-muted">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 15v2m-6 4h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-1V5a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2Z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h1 className="mt-5 text-[17px] font-semibold">{t.up_closed_title}</h1>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{t.up_closed_hint}</p>
          <Link href="/login" className="btn-primary mt-6">
            {t.login}
          </Link>
        </div>
      </Shell>
    );
  }

  const { group, user } = await prepareGuest();
  const ip = clientIpFromHeaders(await headers());
  const dailyLimit = group.ratePerDay || 0;
  const remaining = dailyLimit > 0 ? Math.max(0, dailyLimit - (await guestUploadsToday(ip))) : 0;

  let recent: { id: number; url: string; name: string }[] = [];
  if (config.gallery) {
    const rows = await db
      .select()
      .from(images)
      .where(and(eq(images.userId, user.id), eq(images.status, 'active'), isNull(images.deletedAt)))
      .orderBy(desc(images.createdAt))
      .limit(8);
    const stores = await db.select().from(storages);
    const byId = new Map(stores.map((s) => [s.id, s]));
    recent = rows.map((row) => {
      const storage = byId.get(row.storageId);
      return {
        id: row.id,
        name: row.filename,
        url: storage ? storageUrl(storage, row.pathname) : `/i/${row.pathname}`,
      };
    });
  }

  return (
    <Shell
        siteName={site.siteName}
        signedIn={!!viewer}
        exploreEnabled={site.exploreEnabled}
        notice={site.notice}
        lang={lang}
        icp={site.appearance.icp}
        links={site.appearance.footerLinks}
      >
      <GuestUploader
        captcha={config.captcha}
        dailyLimit={dailyLimit}
        remaining={remaining}
        maxFileSize={group.maxFileSize}
        allowedExt={group.allowedExt.split(',').map((s) => s.trim()).filter(Boolean)}
        retentionDays={group.retentionDays}
        recent={recent}
      />
    </Shell>
  );
}

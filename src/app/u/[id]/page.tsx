import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { getSiteConfig } from '@/lib/settings';
import { getI18n } from '@/lib/i18n';
import { getPublicProfile, listPublicPhotos } from '@/lib/gallery';
import { formatBytes, formatDate } from '@/lib/utils';
import { SiteHeader, SiteFooter } from '@/components/site/SiteHeader';
import { PhotoGrid } from '@/components/site/PhotoGrid';

export const dynamic = 'force-dynamic';

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = Number(id);
  if (!Number.isFinite(userId)) notFound();

  const site = await getSiteConfig();
  const { lang } = await getI18n();
  if (!site.exploreEnabled) redirect('/');

  const me = await getSessionUser();
  const profile = await getPublicProfile(userId);
  if (!profile) notFound();

  const photos = await listPublicPhotos({ authorId: userId, perPage: 30 });

  return (
    <div className="min-h-dvh bg-canvas">
      <SiteHeader siteName={site.siteName} signedIn={!!me} exploreEnabled notice={site.notice} lang={lang} />

      <main className="mx-auto max-w-[1200px] px-5 py-10">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-[19px] font-semibold text-white">
            {(profile.user.isGuest ? '匿' : profile.user.name.slice(0, 1).toUpperCase())}
          </div>
          <div>
            <h1 className="text-[21px] font-semibold tracking-tight">
              {profile.user.isGuest ? '匿名访客' : profile.user.name}
            </h1>
            <p className="mt-1 text-[11.5px] text-muted">
              {profile.user.isGuest ? '游客上传' : '加入于 ' + formatDate(profile.user.createdAt).slice(0, 10)}
            </p>
          </div>

          <dl className="ml-auto flex items-center gap-7">
            {[
              ['公开图片', profile.photoCount.toLocaleString()],
              ['公开相册', String(profile.albums.length)],
              ['已存储', formatBytes(profile.bytes)],
            ].map(([label, value]) => (
              <div key={label} className="text-right">
                <dd className="text-[17px] font-semibold tabular-nums tracking-tight">{value}</dd>
                <dt className="mt-0.5 text-[10.5px] text-muted">{label}</dt>
              </div>
            ))}
          </dl>
        </div>

        {profile.albums.length > 0 && (
          <section className="mt-9">
            <h2 className="text-[13px] font-medium">公开相册</h2>
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {profile.albums.map((album) => (
                <Link
                  key={album.id}
                  href={`/a/${album.id}`}
                  className="group w-[168px] shrink-0 overflow-hidden rounded-xl border border-line bg-surface transition hover:border-accent/40"
                >
                  <div className="flex h-[96px] items-center justify-center bg-[#f3f2ed] text-muted">
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M3 6.5h6l1.8 2.4H21v11H3z" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="truncate text-[12px] font-medium group-hover:text-accent">{album.name}</div>
                    <div className="mt-0.5 text-[10.5px] text-muted">{album.count} 张</div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="mt-9">
          <h2 className="text-[13px] font-medium">公开图片</h2>
          <div className="mt-3">
            <PhotoGrid initial={photos.items} total={photos.total} authorId={userId} perPage={30} />
          </div>
        </section>
      </main>

      <SiteFooter siteName={site.siteName} lang={lang} icp={site.appearance.icp} links={site.appearance.footerLinks} />
    </div>
  );
}

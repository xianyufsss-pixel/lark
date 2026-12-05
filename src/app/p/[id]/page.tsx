import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { getSessionUser } from '@/lib/auth';
import { getSiteConfig } from '@/lib/settings';
import { getI18n } from '@/lib/i18n';
import { getPublicPhoto, relatedPhotos } from '@/lib/gallery';
import { formatBytes, formatDate } from '@/lib/utils';
import { SiteHeader, SiteFooter } from '@/components/site/SiteHeader';
import { PhotoActions } from '@/components/site/PhotoActions';
import { PhotoGrid } from '@/components/site/PhotoGrid';
import { LikeButton, ReportEntry } from '@/components/site/Social';
import { decorateLikes, voterOf } from '@/lib/social';
import { getImageTags } from '@/lib/tags';

export const dynamic = 'force-dynamic';

export default async function PhotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const photoId = Number(id);
  if (!Number.isFinite(photoId)) notFound();

  const site = await getSiteConfig();
  const { lang } = await getI18n();
  const user = await getSessionUser();
  const photo = await getPublicPhoto(photoId);

  if (!photo) {
    // 作者或管理员能看到「未公开」的提示，其他人一律 404
    const [raw] = await db.select().from(images).where(and(eq(images.id, photoId))).limit(1);
    const mine = raw && user && (raw.userId === user.id || user.isAdmin);
    if (!mine) notFound();

    return (
      <div className="min-h-dvh bg-canvas">
        <SiteHeader siteName={site.siteName} signedIn exploreEnabled={site.exploreEnabled} notice={site.notice} lang={lang} />
        <main className="mx-auto mt-24 max-w-[420px] px-5 text-center">
          <h1 className="text-[17px] font-semibold">这张图片未公开</h1>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            它可能是私有图片、已删除，或放在加密相册里。只有你本人登录后能在图片库中看到。
          </p>
          <Link href="/dashboard" className="btn-primary mt-6">
            回到图片库
          </Link>
        </main>
      </div>
    );
  }

  const [decorated] = await decorateLikes([photo], voterOf(user?.id, await headers()));
  const photoTags = getImageTags(photo.id);
  const related = await relatedPhotos(photo, 10);

  const info = [
    ['尺寸', `${photo.width} × ${photo.height}`],
    ['大小', formatBytes(photo.size)],
    ['格式', photo.extension.toUpperCase()],
  ];

  return (
    <div className="min-h-dvh bg-canvas">
      <SiteHeader siteName={site.siteName} signedIn={!!user} exploreEnabled={site.exploreEnabled} notice={site.notice} lang={lang} />

      <main className="mx-auto max-w-[1200px] px-5 py-7">
        <nav className="flex items-center gap-1.5 text-[11.5px] text-muted">
          <Link href="/explore" className="hover:text-ink">
            广场
          </Link>
          <span>/</span>
          <span className="max-w-[320px] truncate text-ink-soft">{photo.filename}</span>
        </nav>

        <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <a
            href={photo.url}
            target="_blank"
            rel="noreferrer"
            title="查看原图"
            className="flex min-h-[380px] items-center justify-center rounded-2xl border border-line bg-[#efeee9] p-3 transition hover:bg-[#ecebe5]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.url}
              alt={photo.filename}
              className="max-h-[calc(100dvh-220px)] max-w-full rounded-lg object-contain shadow-[0_18px_40px_-24px_rgba(23,23,28,0.45)]"
            />
          </a>

          <aside className="space-y-3">
            <div className="rounded-2xl border border-line bg-surface p-5">
              <h1 className="break-all text-[15px] font-semibold leading-snug">{photo.filename}</h1>
              <p className="mt-1.5 text-[11px] text-muted">上传于 {formatDate(photo.createdAt)}</p>

              <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#fbfaf7] px-3 py-2.5">
                {info.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[10px] text-muted">{label}</dt>
                    <dd className="mt-0.5 text-[11.5px] font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>

              {photo.author && (
                <Link
                  href={`/u/${photo.author.id}`}
                  className="mt-4 flex items-center gap-2.5 border-t border-line-soft pt-4"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white">
                    {photo.author.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-medium">{photo.author.name}</span>
                    <span className="block text-[10.5px] text-muted">查看 TA 的公开图片</span>
                  </span>
                  <svg viewBox="0 0 16 16" className="ml-auto h-3.5 w-3.5 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M6 3.5 10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Link>
              )}
            </div>

            {photo.album && (
              <Link
                href={`/a/${photo.album.id}`}
                className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-[12px] transition hover:bg-[#fbfaf7]"
              >
                <svg viewBox="0 0 16 16" className="h-4 w-4 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M2 4.5h4l1.2 1.6H14v7.4H2z" strokeLinejoin="round" />
                </svg>
                <span className="min-w-0 truncate">{photo.album.name}</span>
                <span className="ml-auto text-[10.5px] text-muted">相册</span>
              </Link>
            )}

            <div className="rounded-2xl border border-line bg-surface p-4">
              <div className="mb-3 flex items-center justify-between rounded-xl border border-line bg-[#fbfaf7] px-3 py-2">
                <div className="flex items-center gap-1 text-[#e2566d]">
                  <LikeButton
                    imageId={photo.id}
                    initialCount={decorated.like_count ?? 0}
                    initialLiked={decorated.liked ?? false}
                  />
                  <span className="text-[11.5px] text-muted">喜欢</span>
                </div>
                <ReportEntry imageId={photo.id} />
              </div>

              <PhotoActions
                url={photo.url}
                filename={photo.filename}
                markdown={`![${photo.filename}](${photo.url})`}
                html={`<img src="${photo.url}" alt="${photo.filename}" />`}
                bbcode={`[img]${photo.url}[/img]`}
              />
            </div>

            {photoTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 px-1">
                {photoTags.map((t) => (
                  <Link
                    key={t}
                    href={`/explore?tag=${encodeURIComponent(t)}`}
                    className="rounded-full bg-[#f2f0ea] px-2 py-0.5 text-[10.5px] text-ink-soft transition hover:bg-[#e8e5dd]"
                  >
                    #{t}
                  </Link>
                ))}
              </div>
            )}

            <p className="px-1 text-[10.5px] leading-relaxed text-muted">
              公开图片，任何人获得链接都可以访问。若你是作者且不希望展示，可在图片库中设为私有。
            </p>
          </aside>
        </div>

        {related.length > 0 && (
          <section className="mt-12">
            <div className="mb-4 flex items-end justify-between">
              <h2 className="text-[15px] font-semibold tracking-tight">更多作品</h2>
              {photo.author && (
                <Link href={`/u/${photo.author.id}`} className="text-[11.5px] text-muted hover:text-ink">
                  全部 →
                </Link>
              )}
            </div>
            <PhotoGrid initial={related} total={related.length} />
          </section>
        )}
      </main>

      <SiteFooter siteName={site.siteName} lang={lang} icp={site.appearance.icp} links={site.appearance.footerLinks} />
    </div>
  );
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { getSiteConfig } from '@/lib/settings';
import { galleryStats, listPublicPhotos } from '@/lib/gallery';
import { SiteHeader, SiteFooter } from '@/components/site/SiteHeader';
import { PhotoGrid } from '@/components/site/PhotoGrid';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ q?: string; sort?: string }>;

export default async function ExplorePage({ searchParams }: { searchParams: SearchParams }) {
  const site = await getSiteConfig();
  if (!site.exploreEnabled) redirect('/');

  const user = await getSessionUser();
  const sp = await searchParams;
  const q = sp.q?.trim() || '';
  const sort = sp.sort === 'random' ? 'random' : 'new';

  const [stats, result] = await Promise.all([
    galleryStats(),
    listPublicPhotos({ page: 1, perPage: 30, q: q || undefined, sort }),
  ]);

  return (
    <div className="min-h-dvh bg-canvas">
      <SiteHeader siteName={site.siteName} signedIn={!!user} exploreEnabled />

      <main className="mx-auto max-w-[1200px] px-5 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight">广场</h1>
            <p className="mt-1.5 text-[12px] text-muted">
              {stats.photos.toLocaleString()} 张公开图片 · {stats.authors.toLocaleString()} 位创作者
            </p>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <form action="/explore" className="relative flex-1 sm:flex-none">
              <input type="hidden" name="sort" value={sort} />
              <svg
                viewBox="0 0 16 16"
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <circle cx="7.2" cy="7.2" r="4.2" />
                <path d="M10.4 10.4 13 13" strokeLinecap="round" />
              </svg>
              <input
                name="q"
                defaultValue={q}
                placeholder="搜索文件名或作者"
                className="h-9 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-[12.5px] outline-none transition focus:border-accent/50 focus:ring-4 focus:ring-accent/[0.06] sm:w-[220px]"
              />
            </form>

            <div className="flex rounded-xl border border-line bg-surface p-0.5">
              {[
                ['new', '最新'],
                ['random', '随机'],
              ].map(([key, label]) => (
                <Link
                  key={key}
                  href={`/explore?${new URLSearchParams({ ...(q ? { q } : {}), sort: key }).toString()}`}
                  className={`rounded-[9px] px-2.5 py-1.5 text-[11.5px] transition ${
                    sort === key ? 'bg-ink text-white' : 'text-muted hover:text-ink'
                  }`}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {q && (
          <div className="mt-5 flex items-center gap-2 text-[12px] text-muted">
            <span>
              搜索 <span className="font-medium text-ink">「{q}」</span> · {result.total} 个结果
            </span>
            <Link href={`/explore?sort=${sort}`} className="text-[11px] underline-offset-2 hover:text-ink hover:underline">
              清除
            </Link>
          </div>
        )}

        <div className="mt-6">
          <PhotoGrid initial={result.items} total={result.total} q={q || undefined} sort={sort} perPage={30} />
        </div>
      </main>

      <SiteFooter siteName={site.siteName} />
    </div>
  );
}

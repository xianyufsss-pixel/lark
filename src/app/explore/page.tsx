import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { getSiteConfig } from '@/lib/settings';
import { galleryStats, listPublicPhotos } from '@/lib/gallery';
import { decorateLikes, voterOf } from '@/lib/social';
import { headers } from 'next/headers';
import { PhotoGrid } from '@/components/site/PhotoGrid';
import { popularTags } from '@/lib/tags';
import { SiteFooter } from '@/components/site/SiteHeader';
import { Logo } from '@/components/Logo';
import { NoticeBar } from '@/components/site/NoticeBar';
import { LangSwitch } from '@/components/site/LangSwitch';
import { dictOf, fill, getLang } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ q?: string; sort?: string; tag?: string }>;

const ICON = 'flex h-8 w-8 items-center justify-center rounded-full text-ink-soft transition hover:bg-black/[0.05]';

export default async function ExplorePage({ searchParams }: { searchParams: SearchParams }) {
  const site = await getSiteConfig();
  if (!site.exploreEnabled) redirect('/');

  const user = await getSessionUser();
  const sp = await searchParams;
  const q = sp.q?.trim() || '';
  const sort = sp.sort === 'random' ? 'random' : 'new';
  const tag = sp.tag?.trim() || '';

  const [stats, raw, hotTags] = await Promise.all([
    galleryStats(),
    listPublicPhotos({ page: 1, perPage: 30, q: q || undefined, sort, tag: tag || undefined }),
    Promise.resolve(popularTags(16)),
  ]);

  const items = await decorateLikes(raw.items, voterOf(user?.id, await headers()));
  const lang = await getLang();
  const i18n = dictOf(lang);
  const result = { ...raw, items };

  const sortLink = (key: 'new' | 'random') =>
    `/explore?${new URLSearchParams({ ...(q ? { q } : {}), sort: key }).toString()}`;

  return (
    <div className="min-h-dvh bg-[#f7f8fa]">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/92 backdrop-blur">
        <div className="mx-auto flex h-[54px] max-w-[1400px] items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <Logo className="h-6 w-6" />
            <span className="text-[13px] font-semibold tracking-tight">{i18n.ex_title}</span>
          </Link>
          <span className="hidden text-[11.5px] text-muted sm:inline">
            {fill(i18n.ex_stats, { photos: stats.photos.toLocaleString(), authors: stats.authors.toLocaleString() })}
          </span>

          <div className="ml-auto flex items-center gap-1">
            <LangSwitch lang={lang} />
            <Link href="/explore" className={ICON} title={i18n.ex_refresh}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
            <Link href="/upload" className={ICON} title={i18n.ex_upload}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" strokeLinecap="round" />
              </svg>
            </Link>
            <Link href={user ? '/dashboard' : '/login'} className="btn-primary ml-1 h-8 px-3.5 text-[12px]">
              {user ? i18n.console : i18n.login}
            </Link>
          </div>
        </div>
        <NoticeBar notice={site.notice} />
      </header>

      <main className="mx-auto max-w-[1400px] px-4 pb-16 pt-7 sm:px-6">
        {/* 居中搜索：与兰空一致 */}
        <div className="mx-auto mb-8 flex max-w-[720px] items-center gap-2.5">
          <form action="/explore" className="relative flex-1">
            <input type="hidden" name="sort" value={sort} />
            <svg
              viewBox="0 0 16 16"
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="7.2" cy="7.2" r="4.2" />
              <path d="M10.4 10.4 13 13" strokeLinecap="round" />
            </svg>
            <input
              name="q"
              defaultValue={q}
              placeholder={i18n.ex_search}
              className="h-10 w-full rounded-full border border-line bg-white pl-11 pr-4 text-[13px] outline-none transition placeholder:text-muted/80 focus:border-accent/45 focus:ring-4 focus:ring-accent/[0.06]"
            />
          </form>

          <div className="flex shrink-0 rounded-full border border-line bg-white p-0.5">
            {([
              ['new', i18n.ex_new],
              ['random', i18n.ex_random],
            ] as const).map(([key, label]) => (
              <Link
                key={key}
                href={sortLink(key)}
                className={`rounded-full px-3 py-1.5 text-[12px] transition ${
                  sort === key ? 'bg-ink text-white' : 'text-muted hover:text-ink'
                }`}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>

        {hotTags.length > 0 && (
          <div className="mx-auto mb-5 flex max-w-[860px] flex-wrap items-center justify-center gap-1.5">
            <span className="mr-1 text-[11px] text-muted">{i18n.ex_tags}</span>
            <Link
              href={`/explore?sort=${sort}${q ? `&q=${encodeURIComponent(q)}` : ''}`}
              className={`rounded-full px-2.5 py-1 text-[11.5px] transition ${
                !tag ? 'bg-ink text-white' : 'bg-white text-ink-soft ring-1 ring-line hover:bg-[#f2f0ea]'
              }`}
            >
              {i18n.ex_all}
            </Link>
            {hotTags.map((item) => (
              <Link
                key={item.name}
                href={`/explore?tag=${encodeURIComponent(item.name)}&sort=${sort}`}
                className={`rounded-full px-2.5 py-1 text-[11.5px] transition ${
                  tag === item.name
                    ? 'bg-ink text-white'
                    : 'bg-white text-ink-soft ring-1 ring-line hover:bg-[#f2f0ea]'
                }`}
              >
                {item.name}
                <span className="ml-1 text-[10px] opacity-55">{item.count}</span>
              </Link>
            ))}
          </div>
        )}

        {tag && (
          <div className="mx-auto mb-4 flex max-w-[720px] items-center gap-2 text-[12px] text-muted">
            <span>
              标签 <span className="font-medium text-ink">#{tag}</span> · {result.total} 张
            </span>
            <Link href={`/explore?sort=${sort}`} className="text-[11px] underline-offset-2 hover:text-ink hover:underline">
              {i18n.ex_clear}
            </Link>
          </div>
        )}

        {q && (
          <div className="mx-auto mb-5 flex max-w-[720px] items-center gap-2 text-[12px] text-muted">
            <span>
              搜索 <span className="font-medium text-ink">「{q}」</span> · {result.total} 个结果
            </span>
            <Link href={`/explore?sort=${sort}`} className="text-[11px] underline-offset-2 hover:text-ink hover:underline">
              {i18n.ex_clear}
            </Link>
          </div>
        )}

        <PhotoGrid initial={result.items} total={result.total} q={q || undefined} sort={sort} perPage={30} />
      </main>

      <SiteFooter siteName={site.siteName} lang={lang} icp={site.appearance.icp} links={site.appearance.footerLinks} />
    </div>
  );
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { getSiteConfig } from '@/lib/settings';
import { getGuestConfig } from '@/lib/guest';
import { galleryStats } from '@/lib/gallery';
import { formatBytes } from '@/lib/utils';
import { Logo } from '@/components/Logo';
import { NoticeBar } from '@/components/site/NoticeBar';
import { LangSwitch } from '@/components/site/LangSwitch';
import { getI18n, fill } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

const BTN =
  'group inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-5 text-[13.5px] font-medium text-white shadow-[0_10px_28px_-10px_rgba(0,0,0,.7)] ring-1 ring-white/12 transition hover:brightness-110 active:brightness-95 sm:w-auto';

export default async function HomePage() {
  // 只有真实登录才跳控制台；演示模式的兜底身份仍停留在公开首页
  const user = await getSessionUser(false);
  if (user) redirect('/dashboard');
  const viewer = await getSessionUser();

  const site = await getSiteConfig();
  const { lang, t } = await getI18n();
  const guest = await getGuestConfig();
  const stats = await galleryStats();

  const canUpload = guest.enabled;
  const deskHref = viewer ? '/dashboard' : '/login';

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#05080f] text-white">
      {/* 星空 */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.55]"
        style={{ backgroundImage: 'url(/stars.png)', backgroundSize: '512px 512px' }}
      />
      {/* 星云 */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(75% 55% at 52% 34%, rgba(40,70,128,.55) 0%, rgba(8,12,22,0) 68%)',
        }}
      />
      {/* 地平线：一个巨大球体的上边缘 */}
      <div
        className="pointer-events-none absolute left-1/2 top-[66vh] -translate-x-1/2 rounded-full sm:top-[60vh]"
        style={{
          width: '230vw',
          height: '230vw',
          background:
            'radial-gradient(circle at 50% 50%, #0a1526 0%, #112542 9%, #0a1526 24%, #050a13 58%)',
          boxShadow:
            '0 -1px 1px rgba(150,196,255,.5), 0 -10px 46px -2px rgba(74,138,232,.42), inset 0 2px 22px -6px rgba(120,180,255,.3)',
        }}
      />
      {/* 压暗四角，保证文字可读 */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(125% 95% at 50% 42%, rgba(3,5,10,0) 34%, rgba(3,5,10,.72) 78%, rgba(3,5,10,.94) 100%)',
        }}
      />

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-[1080px] flex-col px-6">
        <header className="flex h-[72px] items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo className="h-7 w-7" inverted />
            <span className="text-[13px] font-semibold tracking-tight text-white/90">
              {site.siteName}
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <LangSwitch lang={lang} tone="dark" />
            <Link
              href={deskHref}
              className="rounded-lg bg-white/[0.08] px-3.5 py-1.5 text-[12.5px] text-white/85 ring-1 ring-white/12 backdrop-blur transition hover:bg-white/[0.14]"
            >
              {viewer ? t.console : t.login}
            </Link>
          </div>
        </header>

        <NoticeBar notice={site.notice} variant="dark" />

        <main className="flex flex-1 flex-col items-center justify-center pb-[10vh] text-center sm:pb-[14vh]">
          <h1 className="text-[46px] font-semibold leading-none tracking-[-0.03em] sm:text-[68px]">
            {site.siteName}
          </h1>

          <p className="mt-5 text-[17px] font-light tracking-wide text-white/70 sm:text-[20px]">
            {t.hero_tagline}
          </p>

          <p className="mt-6 rounded-full bg-black/25 px-4 py-1.5 text-[11.5px] text-white/45 ring-1 ring-white/8 backdrop-blur-sm">
            {fill(t.hero_stats, { photos: stats.photos.toLocaleString(), bytes: formatBytes(stats.bytes) })}
          </p>

          <div className="mt-9 flex w-full flex-col items-center gap-2.5 sm:w-auto sm:flex-row sm:gap-3">
            {site.exploreEnabled && (
              <Link
                href="/explore"
                className={BTN}
                style={{ background: 'linear-gradient(180deg,#3a8df0,#2072d6)' }}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M15.2 8.8l-1.9 4.5-4.5 1.9 1.9-4.5 4.5-1.9Z" strokeLinejoin="round" />
                </svg>
                {t.hero_explore}
              </Link>
            )}

            <Link
              href={canUpload ? '/upload' : '/login'}
              className={BTN}
              style={{ background: 'linear-gradient(180deg,#e05b69,#c53c4c)' }}
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" strokeLinecap="round" />
              </svg>
              {t.hero_upload}
            </Link>

            <Link
              href={deskHref}
              className={BTN}
              style={{ background: 'linear-gradient(180deg,#27a86d,#16875a)' }}
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7">
                <circle cx="12" cy="8.5" r="3.5" />
                <path d="M4.5 20c.8-3.6 3.9-5.6 7.5-5.6s6.7 2 7.5 5.6" strokeLinecap="round" />
              </svg>
              {t.hero_center}
            </Link>
          </div>
        </main>

        <footer className="pb-7 text-center text-[11px] text-white/30">
          {t.copyright} © {new Date().getFullYear()} {site.siteName}
          <span className="mx-2 text-white/15">·</span>
          <Link href="/upload" className="transition hover:text-white/55">
            {t.footer_upload}
          </Link>
          {site.exploreEnabled && (
            <>
              <span className="mx-2 text-white/15">·</span>
              <Link href="/explore" className="transition hover:text-white/55">
                {t.footer_explore}
              </Link>
            </>
          )}
          <span className="mx-2 text-white/15">·</span>
          <Link href="/docs" className="transition hover:text-white/55">
            {t.footer_api}
          </Link>
        </footer>
      </div>
    </div>
  );
}

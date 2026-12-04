'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { NoticeBar, type Notice } from './NoticeBar';
import { LangSwitch } from './LangSwitch';
import { dictOf, type Lang } from '@/lib/i18n-shared';

type Props = {
  siteName: string;
  signedIn?: boolean;
  exploreEnabled?: boolean;
  notice?: Notice | null;
  lang?: Lang;
};

export function SiteHeader({ siteName, signedIn = false, exploreEnabled = true, notice, lang = 'zh' }: Props) {
  const pathname = usePathname();
  const t = dictOf(lang);
  const items = [
    { href: '/', label: t.nav_home, exact: true },
    { href: '/explore', label: t.nav_explore },
    { href: '/docs', label: t.nav_docs },
  ].filter((i) => i.href !== '/explore' || exploreEnabled);

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-[#faf9f6]/85 backdrop-blur-md">
      <NoticeBar notice={notice} />
      <div className="mx-auto flex h-[58px] max-w-[1200px] items-center gap-2.5 px-4 sm:gap-6 sm:px-5">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <Logo className="h-7 w-7" />
          <span className="text-[12.5px] font-semibold tracking-tight sm:text-[13.5px]">{siteName}</span>
        </Link>

        <nav className="flex items-center gap-0.5">
          {items.map((item) => {
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap rounded-lg px-2 py-1.5 text-[12px] transition sm:px-2.5 sm:text-[12.5px] ${
                  item.href === '/docs' ? 'hidden sm:block' : ''
                } ${active ? 'text-ink' : 'text-muted hover:text-ink-soft'}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <LangSwitch lang={lang} />
          {signedIn ? (
            <Link href="/dashboard" className="btn-primary ml-1 h-8 whitespace-nowrap px-3 text-[11.5px] sm:px-3.5 sm:text-[12px]">
              {t.console}
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost h-8 whitespace-nowrap px-2.5 text-[12px] sm:px-3">
                {t.login}
              </Link>
              <Link
                href="/login"
                className="btn-primary hidden h-8 whitespace-nowrap px-3.5 text-[12px] sm:inline-flex"
              >
                {t.register}
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ siteName, lang = 'zh' }: { siteName: string; lang?: Lang }) {
  const t = dictOf(lang);
  return (
    <footer className="mt-16 border-t border-line/70 py-8">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-5 text-[11px] text-muted">
        <span>
          © {new Date().getFullYear()} {siteName} · {t.footer_slogan}
        </span>
        <div className="flex items-center gap-4">
          <Link href="/explore" className="hover:text-ink-soft">
            {t.footer_explore}
          </Link>
          <Link href="/docs" className="hover:text-ink-soft">
            {t.footer_api}
          </Link>
          <Link href="/upload" className="hover:text-ink-soft">
            {t.footer_upload}
          </Link>
        </div>
      </div>
    </footer>
  );
}

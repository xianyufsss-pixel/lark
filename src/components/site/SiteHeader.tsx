'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '@/components/Logo';

type Props = {
  siteName: string;
  signedIn?: boolean;
  exploreEnabled?: boolean;
};

const ITEMS = [
  { href: '/', label: '首页', exact: true },
  { href: '/explore', label: '广场' },
  { href: '/docs', label: '接口' },
];

export function SiteHeader({ siteName, signedIn = false, exploreEnabled = true }: Props) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => i.href !== '/explore' || exploreEnabled);

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-[#faf9f6]/85 backdrop-blur-md">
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
          {signedIn ? (
            <Link href="/dashboard" className="btn-primary h-8 whitespace-nowrap px-3 text-[11.5px] sm:px-3.5 sm:text-[12px]">
              控制台
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost h-8 whitespace-nowrap px-2.5 text-[12px] sm:px-3">
                登录
              </Link>
              <Link
                href="/login"
                className="btn-primary hidden h-8 whitespace-nowrap px-3.5 text-[12px] sm:inline-flex"
              >
                免费注册
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ siteName }: { siteName: string }) {
  return (
    <footer className="mt-16 border-t border-line/70 py-8">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-5 text-[11px] text-muted">
        <span>
          © {new Date().getFullYear()} {siteName} · 图片握在自己手里
        </span>
        <div className="flex items-center gap-4">
          <Link href="/explore" className="hover:text-ink-soft">
            广场
          </Link>
          <Link href="/docs" className="hover:text-ink-soft">
            接口文档
          </Link>
          <Link href="/upload" className="hover:text-ink-soft">
            临时上传
          </Link>
        </div>
      </div>
    </footer>
  );
}

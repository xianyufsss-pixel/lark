'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { LANG_COOKIE, type Lang } from '@/lib/i18n-shared';

/** 语言切换：写 cookie 后刷新服务端组件，文案走 SSR，不需要客户端词典 */
export function LangSwitch({ lang, tone = 'light' }: { lang: Lang; tone?: 'light' | 'dark' }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const next: Lang = lang === 'zh' ? 'en' : 'zh';

  const swap = () => {
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    start(() => router.refresh());
  };

  return (
    <button
      onClick={swap}
      disabled={pending}
      title={lang === 'zh' ? 'Switch to English' : '切换到中文'}
      className={
        tone === 'dark'
          ? 'inline-flex h-8 items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 text-[12px] text-white/80 ring-1 ring-white/12 transition hover:bg-white/[0.14] disabled:opacity-50'
          : 'inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] text-muted transition hover:bg-black/[0.04] hover:text-ink disabled:opacity-50'
      }
    >
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">
        <circle cx="8" cy="8" r="6" />
        <path d="M2 8h12M8 2c1.8 1.8 1.8 10.2 0 12M8 2C6.2 3.8 6.2 12.2 8 14" />
      </svg>
      {pending ? '…' : lang === 'zh' ? 'EN' : '中文'}
    </button>
  );
}

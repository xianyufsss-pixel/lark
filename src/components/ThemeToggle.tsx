'use client';

import { useEffect, useState } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';

function apply(mode: ThemeMode) {
  const prefersDark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useState<ThemeMode>('system');

  useEffect(() => {
    const saved = (document.cookie.match(/lark_theme=([^;]+)/)?.[1] || 'system') as ThemeMode;
    const valid: ThemeMode[] = ['system', 'light', 'dark'];
    setMode(valid.includes(saved) ? saved : 'system');
    apply(valid.includes(saved) ? saved : 'system');
  }, []);

  function choose(next: ThemeMode) {
    setMode(next);
    document.cookie = `lark_theme=${next}; path=/; max-age=31536000; samesite=lax`;
    apply(next);
  }

  const order: ThemeMode[] = ['system', 'light', 'dark'];
  const label = mode === 'system' ? '跟随系统' : mode === 'light' ? '浅色' : '深色';

  if (compact) {
    return (
      <button
        onClick={() => choose(order[(order.indexOf(mode) + 1) % order.length])}
        title={`主题：${label}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"
      >
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.4">
          <circle cx="8" cy="8" r="3.2" />
          <path d="M8 1.2v1.6M8 13.2v1.6M1.2 8h1.6M13.2 8h1.6M3.2 3.2l1.1 1.1M11.7 11.7l1.1 1.1M12.8 3.2l-1.1 1.1M4.3 11.7l-1.1 1.1" strokeLinecap="round" />
        </svg>
      </button>
    );
  }

  return (
    <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
      {order.map((m) => (
        <button
          key={m}
          onClick={() => choose(m)}
          className={`rounded-md px-2.5 py-1 text-[11.5px] transition ${
            mode === m ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'
          }`}
        >
          {m === 'system' ? '跟随系统' : m === 'light' ? '浅色' : '深色'}
        </button>
      ))}
    </div>
  );
}

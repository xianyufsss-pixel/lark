'use client';

import { useEffect, useState } from 'react';
import { dismissToast, subscribeToasts, type ToastItem } from '@/lib/toast';

const ICONS: Record<string, string> = {
  success: 'M4 8.5l2.8 2.8L12 5.6',
  error: 'M8 4.5v4.2M8 11.6v.2',
  info: 'M8 7.2v4.6M8 4.6v.2',
};

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const unsubscribe = subscribeToasts(setItems);
    return () => {
      unsubscribe();
    };
  }, []);

  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[120] flex -translate-x-1/2 flex-col items-center gap-2">
      {items.map((t) => (
        <button
          key={t.id}
          onClick={() => dismissToast(t.id)}
          className={`pointer-events-auto flex animate-fade-up items-center gap-2.5 rounded-full px-4 py-2.5 text-[13px] font-medium shadow-[0_8px_30px_-8px_rgba(20,20,30,0.35)] ${
            t.kind === 'error'
              ? 'bg-danger text-white'
              : t.kind === 'info'
                ? 'bg-ink text-white'
                : 'bg-ink text-white'
          }`}
        >
          <span
            className={`flex h-4 w-4 items-center justify-center rounded-full ${
              t.kind === 'success' ? 'bg-white/20' : 'bg-white/20'
            }`}
          >
            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d={ICONS[t.kind] ?? ICONS.info} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          {t.message}
        </button>
      ))}
    </div>
  );
}

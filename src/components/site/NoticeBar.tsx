'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

export type Notice = {
  enabled: boolean;
  text: string;
  level: 'info' | 'warn' | 'success';
  link: string;
  linkText: string;
};

const STORAGE_KEY = 'lark:notice-dismissed';

const TONE: Record<Notice['level'], { bg: string; border: string; text: string; dot: string }> = {
  info: { bg: 'bg-[#eef2fb]', border: 'border-[#d8e2f6]', text: 'text-[#2b4a86]', dot: 'bg-[#4a7ade]' },
  warn: { bg: 'bg-[#fdf5e7]', border: 'border-[#f3e3c4]', text: 'text-[#8a6323]', dot: 'bg-[#d99a2b]' },
  success: { bg: 'bg-[#eef7f1]', border: 'border-[#d5ebdc]', text: 'text-[#2b6b47]', dot: 'bg-[#3aa06b]' },
};

/** 站点公告条：关掉后按文案指纹记住，改文案会自动重新出现 */
export function NoticeBar({ notice, variant = 'light' }: { notice?: Notice | null; variant?: 'light' | 'dark' }) {
  const [hidden, setHidden] = useState(true);

  const text = notice?.text?.trim() ?? '';

  useEffect(() => {
    if (!notice?.enabled || !text) {
      setHidden(true);
      return;
    }
    try {
      const dismissed = window.localStorage.getItem(STORAGE_KEY);
      setHidden(dismissed === `${notice.level}:${text}`);
    } catch {
      setHidden(false);
    }
  }, [notice?.enabled, notice?.level, text]);

  if (!notice?.enabled || !text || hidden) return null;

  const tone = TONE[notice.level] ?? TONE.info;
  const dark = variant === 'dark';

  const dismiss = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, `${notice.level}:${text}`);
    } catch {
      /* 隐私模式下写不了，就直接隐藏本次 */
    }
    setHidden(true);
  };

  if (dark) {
    return (
      <div className="mb-1 flex justify-center">
        <div className="flex max-w-full items-start gap-2 rounded-full bg-white/[0.07] px-3.5 py-1.5 ring-1 ring-white/12 backdrop-blur">
          <span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
          <p className="min-w-0 text-[11.5px] leading-[18px] text-white/75">
            <span className="whitespace-pre-wrap">{text}</span>
            {notice.link && (
              <Link href={notice.link} className="ml-2 text-white/90 underline underline-offset-2 hover:text-white">
                {notice.linkText || '查看详情'}
              </Link>
            )}
          </p>
          <button onClick={dismiss} className="-mr-1 shrink-0 rounded-full p-0.5 text-white/50 hover:text-white" aria-label="关闭公告">
            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`border-b ${tone.border} ${tone.bg}`}>
      <div className="mx-auto flex max-w-[1200px] items-start gap-2.5 px-4 py-2 sm:px-5">
        <span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
        <p className={`min-w-0 flex-1 text-[12px] leading-[19px] ${tone.text}`}>
          <span className="whitespace-pre-wrap">{text}</span>
          {notice.link && (
            <Link href={notice.link} className="ml-2 underline underline-offset-2 hover:opacity-80">
              {notice.linkText || '查看详情'}
            </Link>
          )}
        </p>
        <button
          onClick={dismiss}
          className={`-mr-1 shrink-0 rounded-md p-1 transition hover:bg-black/5 ${tone.text}`}
          aria-label="关闭公告"
        >
          <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}

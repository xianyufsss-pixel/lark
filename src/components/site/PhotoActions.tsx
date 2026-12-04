'use client';

import { useState } from 'react';
import { toast } from '@/lib/toast';

type Props = {
  url: string;
  filename: string;
  markdown: string;
  html: string;
  bbcode: string;
};

const TABS = [
  ['url', '直链'],
  ['markdown', 'Markdown'],
  ['html', 'HTML'],
  ['bbcode', 'BBCode'],
] as const;

export function PhotoActions({ url, filename, markdown, html, bbcode }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('url');

  const absolute = (value: string) => {
    if (!value.startsWith('/')) return value;
    return typeof window === 'undefined' ? value : `${window.location.origin}${value}`;
  };

  const map = {
    url: absolute(url),
    markdown: markdown.replace(url, absolute(url)),
    html: html.replace(url, absolute(url)),
    bbcode: bbcode.replace(url, absolute(url)),
  };
  const value = map[tab];

  return (
    <div>
      <div className="flex flex-wrap gap-1">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-2 py-1 text-[11px] transition ${
              tab === key ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-black/[0.03]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <input
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-lg border border-line bg-[#fbfaf7] px-2.5 py-2 font-mono text-[11px] text-ink-soft outline-none"
        />
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              toast('已复制');
            } catch {
              toast('复制失败，请手动选择', 'error');
            }
          }}
          className="shrink-0 rounded-lg bg-ink px-3 py-2 text-[11px] font-medium text-white transition hover:bg-ink/85"
        >
          复制
        </button>
      </div>

      <a
        href={absolute(url)}
        download={filename}
        target="_blank"
        rel="noreferrer"
        className="btn-outline mt-2 h-9 w-full text-[12px]"
      >
        下载原图
      </a>
    </div>
  );
}

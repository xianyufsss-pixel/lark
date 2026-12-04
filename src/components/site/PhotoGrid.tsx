'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { PublicPhoto } from '@/lib/gallery';
import { formatBytes } from '@/lib/utils';
import { toast } from '@/lib/toast';

type Props = {
  initial: PublicPhoto[];
  total: number;
  q?: string;
  sort?: 'new' | 'random';
  authorId?: number;
  perPage?: number;
};

async function copy(text: string) {
  const url = text.startsWith('/') ? `${window.location.origin}${text}` : text;
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = url;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  }
}

export function PhotoGrid({ initial, total, q, sort = 'new', authorId, perPage = 24 }: Props) {
  const [items, setItems] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(initial.length < total);
  const [page, setPage] = useState(1);

  async function loadMore() {
    if (loading) return;
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page + 1), per_page: String(perPage), sort });
      if (q) sp.set('q', q);
      if (authorId) sp.set('author', String(authorId));
      const res = await fetch(`/api/v2/explore?${sp.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '加载失败');
      const next: PublicPhoto[] = json.data.items;
      setItems((prev) => [...prev, ...next]);
      setPage((p) => p + 1);
      setHasMore(json.data.has_more);
    } catch (err) {
      toast(err instanceof Error ? err.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="py-24 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f2f0ea] text-muted">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M4 16l4.5-4.5a2 2 0 0 1 2.8 0L16 16m-2-2 1.5-1.5a2 2 0 0 1 2.8 0L20 14M4 5h16v14H4z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <p className="mt-4 text-[13px] text-muted">{q ? `没有找到「${q}」相关的图片` : '还没有公开图片'}</p>
        {!q && (
          <Link href="/upload" className="btn-primary mt-5 h-9 px-4 text-[12.5px]">
            上传第一张
          </Link>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="columns-2 gap-3.5 sm:columns-3 lg:columns-4 xl:columns-5">
        {items.map((photo) => (
          <PhotoCard key={photo.id} photo={photo} />
        ))}
      </div>

      {hasMore && (
        <div className="mt-8 flex justify-center">
          <button onClick={() => void loadMore()} disabled={loading} className="btn-outline px-6">
            {loading ? '加载中…' : '加载更多'}
          </button>
        </div>
      )}
      {!hasMore && items.length > 12 && (
        <p className="mt-8 text-center text-[11px] text-muted">已经到底了 · 共 {total} 张</p>
      )}
    </div>
  );
}

function PhotoCard({ photo }: { photo: PublicPhoto }) {
  const ratio = photo.width && photo.height ? photo.width / photo.height : 4 / 3;

  return (
    <div className="group relative mb-3.5 break-inside-avoid overflow-hidden rounded-xl bg-[#f2f0ea]">
      <Link href={`/p/${photo.id}`} className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo.thumb}
          alt={photo.filename}
          loading="lazy"
          style={{ aspectRatio: String(ratio) }}
          className="w-full object-cover transition duration-500 group-hover:scale-[1.03]"
        />
      </Link>

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/0 to-black/0 opacity-0 transition group-hover:opacity-100" />

      <div className="absolute inset-x-0 bottom-0 flex translate-y-1.5 items-end justify-between gap-2 p-2.5 opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-medium text-white drop-shadow">{photo.filename}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/70">
            <span>{photo.width}×{photo.height}</span>
            <span>·</span>
            <span>{formatBytes(photo.size)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={async (e) => {
            e.preventDefault();
            if (await copy(photo.url)) toast('直链已复制');
            else toast('复制失败', 'error');
          }}
          className="shrink-0 rounded-lg bg-white/15 px-2 py-1 text-[10.5px] text-white backdrop-blur transition hover:bg-white/25"
        >
          复制
        </button>
      </div>

      {photo.author && (
        <Link
          href={`/u/${photo.author.id}`}
          onClick={(e) => e.stopPropagation()}
          className="absolute left-2.5 top-2.5 max-w-[70%] truncate rounded-full bg-black/35 px-2 py-0.5 text-[10px] text-white/90 opacity-0 backdrop-blur transition hover:bg-black/55 group-hover:opacity-100"
        >
          {photo.author.name}
        </Link>
      )}
    </div>
  );
}

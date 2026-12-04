'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Logo } from './Logo';
import { useWorkspace } from './Workspace';
import { toast } from '@/lib/toast';
import { formatBytes, cn } from '@/lib/utils';

type NavItem = { href: string; label: string; icon: React.ReactNode; adminOnly?: boolean };

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 20 20" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const NAV: NavItem[] = [
  {
    href: '/dashboard',
    label: '图片库',
    icon: <Icon d="M3 5.8A1.8 1.8 0 0 1 4.8 4h3l1.6 2h5.8A1.8 1.8 0 0 1 17 7.8v6.4A1.8 1.8 0 0 1 15.2 16H4.8A1.8 1.8 0 0 1 3 14.2V5.8Z" />,
  },
  {
    href: '/explore',
    label: '广场',
    icon: <Icon d="M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M12.6 7.4l-1.6 3.6-3.6 1.6 1.6-3.6 3.6-1.6Z" />,
  },
  {
    href: '/dashboard?trash=1',
    label: '回收站',
    icon: <Icon d="M4 6h12M8 6V4.8A.8.8 0 0 1 8.8 4h2.4a.8.8 0 0 1 .8.8V6M6 6l.7 9.2a1.6 1.6 0 0 0 1.6 1.5h3.4a1.6 1.6 0 0 0 1.6-1.5L14 6" />,
  },
  {
    href: '/settings',
    label: '设置',
    icon: <Icon d="M10 12.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z M15.6 12.2l.9.7-1.4 2.4-1.1-.4a2 2 0 0 1-.7.4l-.2 1.2H9.7l-.2-1.2a2 2 0 0 1-.7-.4l-1.1.4-1.4-2.4.9-.7a2 2 0 0 1 0-.8l-.9-.7 1.4-2.4 1.1.4a2 2 0 0 1 .7-.4l.2-1.2h2.4l.2 1.2a2 2 0 0 1 .7.4l1.1-.4 1.4 2.4-.9.7a2 2 0 0 1 0 .8Z" />,
  },
  {
    href: '/admin',
    label: '管理',
    adminOnly: true,
    icon: <Icon d="M10 3.2l5.2 2v4.1c0 3.1-2.1 5.6-5.2 6.7-3.1-1.1-5.2-3.6-5.2-6.7V5.2l5.2-2Z" />,
  },
];

export function AppShell({
  user,
  siteName,
  demo,
  children,
}: {
  user: { id: number; name: string; email: string; isAdmin: boolean };
  siteName: string;
  demo?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const inTrash = searchParams.get('trash') === '1';
  const { profile, albums, refreshAlbums } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const [albumName, setAlbumName] = useState('');
  const [busy, setBusy] = useState(false);

  const used = profile?.capacity_used ?? 0;
  const max = profile?.capacity_max ?? 0;
  const percent = max > 0 ? Math.min(100, (used / max) * 100) : 0;

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  async function createAlbum() {
    const name = albumName.trim();
    if (!name) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v2/albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const json = await res.json();
      if (json.status !== 'success') {
        toast(json.message || '创建失败', 'error');
        return;
      }
      await refreshAlbums();
      setAlbumName('');
      setCreating(false);
      toast('相册已创建');
    } finally {
      setBusy(false);
    }
  }

  const nav = NAV.filter((n) => !n.adminOnly || user.isAdmin);

  async function shareAlbum(albumId: number, name: string) {
    const res = await fetch('/api/v2/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ album_id: albumId }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '创建分享失败', 'error');
    try {
      await navigator.clipboard.writeText(json.data.url);
      toast(`「${name}」的分享链接已复制`);
    } catch {
      toast(`分享地址：${json.data.url}`);
    }
  }

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[236px] flex-col border-r border-line bg-[#faf9f6] lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <Logo className="h-8 w-8" />
          <div className="leading-tight">
            <div className="max-w-[150px] truncate text-[14px] font-semibold tracking-tight">{siteName}</div>
            <div className="text-[10.5px] text-muted">Image Host</div>
          </div>
        </div>

        <nav className="px-3">
          {nav.map((item) => {
            const active =
              item.href === '/dashboard'
                ? pathname === '/dashboard' && !inTrash
                : item.href.startsWith('/dashboard?trash')
                  ? pathname === '/dashboard' && inTrash
                  : pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'mb-0.5 flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition',
                  active ? 'bg-ink text-white' : 'text-ink-soft hover:bg-black/[0.04] hover:text-ink',
                )}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-6 flex items-center justify-between px-5 pb-2">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">相册</span>
          <button
            onClick={() => setCreating((v) => !v)}
            className="rounded-md p-1 text-muted transition hover:bg-black/5 hover:text-ink"
            aria-label="新建相册"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M8 3.5v9M3.5 8h9" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {creating && (
          <div className="mx-3 mb-2 animate-fade">
            <input
              autoFocus
              value={albumName}
              onChange={(e) => setAlbumName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createAlbum();
                if (e.key === 'Escape') setCreating(false);
              }}
              placeholder="相册名称，回车确认"
              className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] outline-none focus:border-accent/60"
            />
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {albums.length === 0 && !creating && (
            <p className="px-3 py-2 text-[11.5px] leading-relaxed text-muted/80">
              还没有相册。点击右上角 + 新建，用来归类不同项目的图片。
            </p>
          )}
          {albums.map((a) => (
            <div
              key={a.id}
              className="group flex items-center rounded-lg pr-1.5 transition hover:bg-black/[0.04]"
            >
              <Link
                href={`/dashboard?album=${a.id}`}
                className="flex min-w-0 flex-1 items-center justify-between py-1.5 pl-3 text-[12.5px] text-ink-soft transition group-hover:text-ink"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#c9c6bd] group-hover:bg-accent" />
                  <span className="truncate">{a.name}</span>
                </span>
                <span className="shrink-0 text-[10.5px] tabular-nums text-muted">{a.image_count}</span>
              </Link>
              <button
                onClick={(e) => {
                  e.preventDefault();
                  void shareAlbum(a.id, a.name);
                }}
                title="复制相册分享链接"
                className="ml-1 shrink-0 rounded-md p-1 text-muted opacity-0 transition hover:bg-black/5 hover:text-ink group-hover:opacity-100"
              >
                <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <circle cx="12" cy="3.5" r="1.8" />
                  <circle cx="4" cy="8" r="1.8" />
                  <circle cx="12" cy="12.5" r="1.8" />
                  <path d="M5.6 7.1l4.8-2.7M5.6 8.9l4.8 2.7" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          ))}
        </div>

        <div className="px-3 pb-1">
          <Link
            href="/docs"
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12px] text-muted transition hover:bg-black/[0.04] hover:text-ink"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M5 3.5h7l3 3v10H5v-13Z" strokeLinejoin="round" />
              <path d="M7.5 8h5M7.5 11h5M7.5 14h3" strokeLinecap="round" />
            </svg>
            接口文档
          </Link>
        </div>

        <div className="border-t border-line px-4 py-4">
          <div className="mb-2 flex items-baseline justify-between text-[11px]">
            <span className="text-muted">存储用量</span>
            <span className="tabular-nums text-ink-soft">
              {formatBytes(used)}
              <span className="text-muted"> / {max > 0 ? formatBytes(max) : '不限'}</span>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[#eae8e2]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#5b54ff] to-[#8b86ff] transition-all"
              style={{ width: `${max > 0 ? Math.max(2, percent) : 6}%` }}
            />
          </div>

          <div className="mt-4 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[12.5px] font-medium">{user.name}</div>
              <div className="truncate text-[10.5px] text-muted">{user.email}</div>
            </div>
            <button
              onClick={logout}
              className="rounded-md p-1.5 text-muted transition hover:bg-black/5 hover:text-ink"
              title="退出登录"
            >
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M6 3.5H4.2A1.2 1.2 0 0 0 3 4.7v6.6a1.2 1.2 0 0 0 1.2 1.2H6M10 5.5L12.5 8 10 10.5M12.5 8H6.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {/* 移动端顶栏 */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2">
          <Logo className="h-7 w-7" />
          <span className="max-w-[160px] truncate text-[13px] font-semibold">{siteName}</span>
        </Link>
        <nav className="flex items-center gap-1 text-[12px]">
          <Link href="/dashboard" className="rounded-lg px-2.5 py-1.5 text-ink-soft hover:bg-black/5">
            图片
          </Link>
          <Link href="/settings" className="rounded-lg px-2.5 py-1.5 text-ink-soft hover:bg-black/5">
            设置
          </Link>
        </nav>
      </header>

      <main className="lg:pl-[236px]">
        {demo && (
          <div className="border-b border-[#efe0bd] bg-[#fffbf0] px-4 py-2 text-center text-[11.5px] leading-relaxed text-[#8a6a1f]">
            演示实例 · 已自动登录管理员，可直接上传与浏览；公开链接，请勿上传私密图片
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useWorkspace } from '@/components/Workspace';
import { useUploader } from '@/components/Uploader';
import { ImageDrawer } from '@/components/ImageDrawer';
import { QrCode, downloadQrCode } from '@/components/QrCode';
import { toast } from '@/lib/toast';
import { withOrigin } from '@/lib/link';
import { cn, formatBytes } from '@/lib/utils';
import type { ApiImage, ImageMeta } from '@/lib/types';

export function DashboardView() {
  const params = useSearchParams();
  const albumParam = params.get('album');
  const trash = params.get('trash') === '1';

  const { albums, profile, refreshProfile } = useWorkspace();
  // 管理员专用的「游客上传」视图
  const guestScope = params.get('owner') === 'guest' && !!profile?.is_admin;
  const { open, openEditor } = useUploader();

  const [images, setImages] = useState<ApiImage[]>([]);
  const [meta, setMeta] = useState<ImageMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [detail, setDetail] = useState<ApiImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState({ tag: '', minMb: '', maxMb: '', from: '', to: '', sort: 'created' });
  const [filterOpen, setFilterOpen] = useState(false);
  const [folderId, setFolderId] = useState<number | '' | null>('');
  const [folders, setFolders] = useState<{ id: number; name: string; image_count: number; parent_id: number | null }[]>([]);
  const [folderCount, setFolderCount] = useState({ uncategorized: 0 });
  const [folderModal, setFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const albumId = albumParam ? Number(albumParam) : null;
  const albumName = albumId ? albums.find((a) => a.id === albumId)?.name : null;

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 320);
    return () => clearTimeout(t);
  }, [q]);

  const loadFolders = async () => {
    try {
      const res = await fetch('/api/v2/folders', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') {
        setFolders(json.data.data);
        setFolderCount({ uncategorized: json.data.uncategorized ?? 0 });
      }
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    void loadFolders();
  }, []);

  useEffect(() => {
    setSelected(new Set());
  }, [albumId, trash, debouncedQ, guestScope, filters, folderId]);

  const load = async (page: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);

    const sp = new URLSearchParams();
    sp.set('page', String(page));
    sp.set('per_page', '30');
    if (albumId) sp.set('album_id', String(albumId));
    if (folderId !== '') sp.set('folder_id', folderId === null ? '0' : String(folderId));
    if (trash) sp.set('trash', '1');
    if (guestScope) sp.set('owner', 'guest');
    if (debouncedQ) sp.set('q', debouncedQ);
    if (filters.tag.trim()) sp.set('tag', filters.tag.trim());
    if (filters.minMb) sp.set('min_size', String(Math.round(Number(filters.minMb) * 1024 * 1024)));
    if (filters.maxMb) sp.set('max_size', String(Math.round(Number(filters.maxMb) * 1024 * 1024)));
    if (filters.from) sp.set('from', String(new Date(filters.from).getTime()));
    if (filters.to) sp.set('to', String(new Date(filters.to).getTime() + 86_400_000 - 1));
    if (filters.sort !== 'created') sp.set('sort', filters.sort);

    try {
      const res = await fetch(`/api/v2/images?${sp.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') {
        const list: ApiImage[] = json.data.data;
        setImages((prev) => (append ? [...prev, ...list] : list));
        setMeta(json.data.meta);
      } else {
        toast(json.message || '加载失败', 'error');
      }
    } catch {
      toast('网络异常，请刷新重试', 'error');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void load(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [albumId, trash, debouncedQ, guestScope, filters, folderId]);

  useEffect(() => {
    const handler = () => void load(1, false);
    window.addEventListener('lark:uploaded', handler);
    return () => window.removeEventListener('lark:uploaded', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [albumId, trash, debouncedQ, guestScope, filters, folderId]);

  const toggle = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = images.length > 0 && images.every((i) => selected.has(i.id));

  const batch = async (action: 'trash' | 'restore' | 'purge') => {
    if (selected.size === 0) return;
    if (action === 'purge' && !window.confirm(`彻底删除 ${selected.size} 张图片？文件将从存储中移除，不可恢复。`)) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v2/images', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: [...selected],
          restore: action === 'restore',
          force: action === 'purge',
        }),
      });
      const json = await res.json();
      if (json.status !== 'success') {
        toast(json.message || '操作失败', 'error');
        return;
      }
      toast(action === 'trash' ? '已移入回收站' : action === 'restore' ? '已恢复' : '已彻底删除');
      setSelected(new Set());
      await load(1, false);
      void refreshProfile();
    } finally {
      setBusy(false);
    }
  };

  const moveSelected = async (target: number | null) => {
    if (selected.size === 0) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v2/images', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...selected], folder_id: target }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '移动失败', 'error');
      toast(target === null ? '已移到未分类' : '已移动到文件夹');
      setSelected(new Set());
      void load(1, false);
      void loadFolders();
    } finally {
      setBusy(false);
    }
  };

  const createFolder = async () => {
    const name = newFolderName.trim();
    if (!name) return toast('请输入文件夹名称', 'error');
    const res = await fetch('/api/v2/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '创建失败', 'error');
    setNewFolderName('');
    toast('文件夹已创建');
    void loadFolders();
  };

  const deleteFolder = async (id: number) => {
    if (!window.confirm('删除文件夹？其中的图片会移回未分类，不会被删除。')) return;
    const res = await fetch(`/api/v2/folders?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '删除失败', 'error');
    if (folderId === id) setFolderId('');
    toast('文件夹已删除');
    void loadFolders();
  };

  const totalSize = useMemo(() => images.reduce((s, i) => s + i.size, 0), [images]);
  const activeFilters = [
    filters.tag.trim(),
    filters.minMb,
    filters.maxMb,
    filters.from,
    filters.to,
    filters.sort !== 'created' ? '1' : '',
  ].filter(Boolean).length;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 px-5 py-4 backdrop-blur-md lg:px-9 lg:py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-[22px] font-semibold tracking-tight lg:text-[25px]">
              {trash ? '回收站' : guestScope ? '游客上传' : albumName || '图片库'}
            </h1>
            <span className="text-[12px] text-muted">
              {meta ? `${meta.total} 张` : '—'}
              {!trash && images.length > 0 && (
                <span className="hidden sm:inline"> · 本页 {formatBytes(totalSize)}</span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative hidden sm:block">
              <svg
                viewBox="0 0 16 16"
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <circle cx="7.2" cy="7.2" r="4.2" />
                <path d="M10.4 10.4L13 13" strokeLinecap="round" />
              </svg>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜索文件名"
                className="h-9 w-[200px] rounded-xl border border-line bg-surface pl-9 pr-3 text-[12.5px] outline-none transition focus:border-accent/50 focus:ring-4 focus:ring-accent/[0.06]"
              />
            </div>

            <button
              onClick={() => setFilterOpen((v) => !v)}
              className={cn(
                'hidden h-9 items-center gap-1.5 rounded-xl border px-3 text-[12.5px] transition sm:inline-flex',
                filterOpen || activeFilters > 0
                  ? 'border-accent/40 bg-accent-soft text-accent'
                  : 'border-line bg-surface text-ink-soft hover:border-[#d6d3c9]',
              )}
            >
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M2.5 4h11M4.5 8h7M6.5 12h3" strokeLinecap="round" />
              </svg>
              筛选
              {activeFilters > 0 && (
                <span className="rounded-full bg-accent px-1.5 text-[10px] leading-[15px] text-white">
                  {activeFilters}
                </span>
              )}
            </button>

            {!trash && !guestScope && (
              <button
                onClick={() => setFolderModal(true)}
                className="hidden h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-[12.5px] text-ink-soft transition hover:border-[#d6d3c9] sm:inline-flex"
                title="管理文件夹"
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v5.5A1.5 1.5 0 0 1 12.5 13h-9A1.5 1.5 0 0 1 2 11.5v-7Z" strokeLinejoin="round" />
                </svg>
                文件夹
              </button>
            )}

            {!trash && !guestScope && (
              <div className="flex items-center gap-2">
                <button
                  onClick={openEditor}
                  className="btn-outline h-9 px-3 text-[13px]"
                  title="先裁剪或旋转，再上传"
                >
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                    <path d="M3 5.5V3h8.5M5.5 3v8.5H13" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  裁剪上传
                </button>
                <button onClick={open} className="btn-primary h-9 px-3.5 text-[13px]">
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M8 3v10M3 8h10" strokeLinecap="round" />
                  </svg>
                  上传图片
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {filterOpen && (
        <div className="border-b border-line/70 bg-[#fbfaf7] px-5 py-3.5 lg:px-9">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-muted">文件夹</span>
              <select
                value={folderId === null ? '0' : folderId === '' ? '' : String(folderId)}
                onChange={(e) => {
                  const v = e.target.value;
                  setFolderId(v === '' ? '' : v === '0' ? null : Number(v));
                }}
                className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px] outline-none focus:border-accent/50"
              >
                <option value="">全部图片</option>
                <option value="0">未分类（{folderCount.uncategorized}）</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}（{f.image_count}）
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-muted">标签</span>
              <input
                value={filters.tag}
                onChange={(e) => setFilters({ ...filters, tag: e.target.value })}
                placeholder="例如 渐变"
                className="h-8 w-[130px] rounded-lg border border-line bg-surface px-2.5 text-[12px] outline-none focus:border-accent/50"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-muted">最小体积（MB）</span>
              <input
                type="number"
                min={0}
                value={filters.minMb}
                onChange={(e) => setFilters({ ...filters, minMb: e.target.value })}
                placeholder="0"
                className="h-8 w-[110px] rounded-lg border border-line bg-surface px-2.5 text-[12px] outline-none focus:border-accent/50"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-muted">最大体积（MB）</span>
              <input
                type="number"
                min={0}
                value={filters.maxMb}
                onChange={(e) => setFilters({ ...filters, maxMb: e.target.value })}
                placeholder="不限"
                className="h-8 w-[110px] rounded-lg border border-line bg-surface px-2.5 text-[12px] outline-none focus:border-accent/50"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-muted">起始日期</span>
              <input
                type="date"
                value={filters.from}
                onChange={(e) => setFilters({ ...filters, from: e.target.value })}
                className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px] outline-none focus:border-accent/50"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-muted">结束日期</span>
              <input
                type="date"
                value={filters.to}
                onChange={(e) => setFilters({ ...filters, to: e.target.value })}
                className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px] outline-none focus:border-accent/50"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-muted">排序</span>
              <select
                value={filters.sort}
                onChange={(e) => setFilters({ ...filters, sort: e.target.value })}
                className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px] outline-none focus:border-accent/50"
              >
                <option value="created">最新上传</option>
                <option value="size">文件最大</option>
                <option value="views">访问最多</option>
              </select>
            </label>
            {activeFilters > 0 && (
              <button
                onClick={() =>
                  setFilters({ tag: '', minMb: '', maxMb: '', from: '', to: '', sort: 'created' })
                }
                className="mb-0.5 text-[11.5px] text-muted underline-offset-2 hover:text-ink hover:underline"
              >
                清空筛选
              </button>
            )}
          </div>
        </div>
      )}

      <div className="px-5 py-5 lg:px-9 lg:py-6">
        {guestScope && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-[#fbfaf7] px-3.5 py-2.5 text-[11.5px] text-muted">
            <span className="rounded bg-[#f3f1ec] px-1.5 py-0.5 text-[10.5px] font-medium text-ink-soft">
              管理员视图
            </span>
            这些图片由未登录访客上传，公开可访问，超过保留期会自动清理。
            <a href="/dashboard" className="ml-auto text-ink-soft underline-offset-2 hover:underline">
              返回我的图片
            </a>
          </div>
        )}
        {loading ? (
          <div className="columns-2 gap-3.5 sm:columns-3 xl:columns-4 2xl:columns-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="skeleton mb-3.5 break-inside-avoid rounded-xl"
                style={{ height: `${140 + ((i * 37) % 120)}px` }}
              />
            ))}
          </div>
        ) : images.length === 0 ? (
          <EmptyState trash={trash} onUpload={open} />
        ) : (
          <>
            <div className="columns-2 gap-3.5 sm:columns-3 xl:columns-4 2xl:columns-5">
              {images.map((img) => (
                <ImageCard
                  key={img.id}
                  image={img}
                  selected={selected.has(img.id)}
                  onToggle={(e) => {
                    e.stopPropagation();
                    toggle(img.id);
                  }}
                  onOpen={() => setDetail(img)}
                  trash={trash}
                  onChanged={() => {
                    void load(1, false);
                    void refreshProfile();
                  }}
                />
              ))}
            </div>

            {meta && meta.current_page < meta.last_page && (
              <div className="mt-8 flex justify-center">
                <button
                  onClick={() => void load(meta.current_page + 1, true)}
                  disabled={loadingMore}
                  className="btn-outline px-5"
                >
                  {loadingMore ? '加载中…' : '加载更多'}
                </button>
              </div>
            )}

            {images.length > 0 && (
              <div className="mt-10 flex items-center justify-between border-t border-line pt-4 text-[11.5px] text-muted">
                <button
                  onClick={() =>
                    setSelected(allSelected ? new Set() : new Set(images.map((i) => i.id)))
                  }
                  className="rounded-md px-2 py-1 hover:bg-black/[0.04] hover:text-ink"
                >
                  {allSelected ? '取消全选' : '全选本页'}
                </button>
                <span>共 {meta?.total ?? images.length} 张图片</span>
              </div>
            )}
          </>
        )}
      </div>

      {selected.size > 0 && (
        <div className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 animate-fade-up items-center gap-3 rounded-2xl border border-white/10 bg-ink px-4 py-2.5 text-white shadow-[0_18px_50px_-15px_rgba(0,0,0,0.5)]">
          <span className="text-[12.5px] tabular-nums">已选 {selected.size} 张</span>
          <span className="h-4 w-px bg-white/15" />
          {trash ? (
            <>
              <button
                onClick={() => void batch('restore')}
                disabled={busy}
                className="rounded-lg px-2.5 py-1 text-[12.5px] hover:bg-white/10 disabled:opacity-50"
              >
                恢复
              </button>
              <button
                onClick={() => void batch('purge')}
                disabled={busy}
                className="rounded-lg px-2.5 py-1 text-[12.5px] text-[#ff9d9d] hover:bg-white/10 disabled:opacity-50"
              >
                彻底删除
              </button>
            </>
          ) : (
            <>
              <select
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  void moveSelected(v === '0' ? null : Number(v));
                  e.target.value = '';
                }}
                disabled={busy}
                defaultValue=""
                className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[12px] text-white outline-none disabled:opacity-50"
              >
                <option value="" disabled>移到文件夹…</option>
                <option value="0">未分类</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
              <button
                onClick={() => void batch('trash')}
                disabled={busy}
                className="rounded-lg px-2.5 py-1 text-[12.5px] text-[#ff9d9d] hover:bg-white/10 disabled:opacity-50"
              >
                移入回收站
              </button>
            </>
          )}
          <span className="h-4 w-px bg-white/15" />
          <button
            onClick={() => setSelected(new Set())}
            className="rounded-lg px-2.5 py-1 text-[12.5px] text-white/60 hover:bg-white/10"
          >
            取消
          </button>
        </div>
      )}

      {folderModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-5 backdrop-blur-sm animate-fade"
          onClick={() => setFolderModal(false)}
        >
          <div
            className="w-full max-w-[420px] animate-scale-in rounded-2xl border border-line bg-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">管理文件夹</h2>
              <button
                onClick={() => setFolderModal(false)}
                className="rounded-lg p-1 text-muted hover:bg-black/5 hover:text-ink"
              >
                <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <p className="mt-1 text-[12px] text-muted">用文件夹给图片分类，可在筛选栏快速切换。</p>

            <div className="mt-4 flex gap-2">
              <input
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createFolder();
                }}
                placeholder="新文件夹名称"
                className="input h-10 flex-1"
              />
              <button onClick={() => void createFolder()} disabled={!newFolderName.trim()} className="btn-primary h-10 px-4 text-[12.5px]">
                新建
              </button>
            </div>

            <div className="mt-4 max-h-[280px] space-y-1 overflow-y-auto">
              {folders.length === 0 && (
                <p className="py-6 text-center text-[12.5px] text-muted">还没有文件夹，先新建一个吧。</p>
              )}
              {folders.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded-lg border border-line-soft px-3 py-2">
                  <button
                    onClick={() => {
                      setFolderId(f.id);
                      setFolderModal(false);
                    }}
                    className="flex min-w-0 items-center gap-2 text-left text-[12.5px] hover:text-accent"
                  >
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v5.5A1.5 1.5 0 0 1 12.5 13h-9A1.5 1.5 0 0 1 2 11.5v-7Z" strokeLinejoin="round" />
                    </svg>
                    <span className="truncate">{f.name}</span>
                    <span className="shrink-0 text-[11px] text-muted">{f.image_count} 张</span>
                  </button>
                  <button
                    onClick={() => void deleteFolder(f.id)}
                    className="ml-2 shrink-0 rounded p-1 text-muted hover:bg-danger-soft hover:text-danger"
                    title="删除文件夹"
                  >
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M3 4h10M6 4V3h4v1m-6 0 .5 9h7L12 4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ImageDrawer
        image={detail}
        onClose={() => setDetail(null)}
        onChanged={async () => {
          await load(1, false);
          void refreshProfile();
        }}
      />
    </div>
  );
}

function EmptyState({ trash, onUpload }: { trash: boolean; onUpload: () => void }) {
  if (trash) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface/50 py-24 text-center">
        <div className="text-[14px] font-medium">回收站是空的</div>
        <p className="mt-1.5 text-[12.5px] text-muted">删除的图片会先放到这里，随时可以恢复。</p>
      </div>
    );
  }

  return (
    <button
      onClick={onUpload}
      className="group flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#dddad1] bg-surface/60 py-24 text-center transition hover:border-accent/40 hover:bg-accent-soft/30"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f1efe9] text-ink-soft transition group-hover:bg-accent-soft group-hover:text-accent">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M12 16V5m0 0L8 9m4-4l4 4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 15v3.4A1.6 1.6 0 0 0 5.6 20h12.8a1.6 1.6 0 0 0 1.6-1.6V15" strokeLinecap="round" />
        </svg>
      </div>
      <div className="mt-4 text-[15px] font-medium">拖拽图片到这里</div>
      <p className="mt-1.5 text-[12.5px] text-muted">
        也可以点击选择文件，或直接 <kbd className="rounded border border-line bg-white px-1.5 py-0.5 font-mono text-[10.5px]">Ctrl</kbd>
        <span className="mx-0.5">+</span>
        <kbd className="rounded border border-line bg-white px-1.5 py-0.5 font-mono text-[10.5px]">V</kbd> 粘贴
      </p>
    </button>
  );
}

function ImageCard({
  image,
  selected,
  onToggle,
  onOpen,
  trash,
  onChanged,
}: {
  image: ApiImage;
  selected: boolean;
  onToggle: (e: React.MouseEvent) => void;
  onOpen: () => void;
  trash: boolean;
  onChanged: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [menu, setMenu] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(withOrigin(text));
      toast(`${label}已复制`);
    } catch {
      toast('复制失败，请手动选择', 'error');
    }
    setMenu(false);
  }

  async function remove() {
    if (!window.confirm(trash ? '彻底删除这张图片？不可恢复。' : '移入回收站？')) return;
    const res = await fetch(`/api/v2/images/${image.id}${trash ? '?force=1' : ''}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status === 'success') {
      toast(trash ? '已彻底删除' : '已移入回收站');
      onChanged();
    } else {
      toast(json.message || '删除失败', 'error');
    }
    setMenu(false);
  }

  return (
    <>
    <div
      onClick={onOpen}
      className={`group relative mb-3.5 break-inside-avoid cursor-pointer overflow-hidden rounded-xl border bg-surface transition-all duration-200 ${
        selected ? 'border-accent ring-2 ring-accent/25' : 'border-line hover:border-[#d6d3c9]'
      }`}
    >
      {!loaded && <div className="skeleton absolute inset-0" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.thumb_url}
        alt={image.filename}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        className={`block w-full transition-transform duration-500 group-hover:scale-[1.02] ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ aspectRatio: `${image.width || 4} / ${image.height || 3}` }}
      />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/25 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />

      <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5 opacity-0 transition group-hover:opacity-100">
        <button
          onClick={onToggle}
          className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
            selected
              ? 'border-accent bg-accent text-white'
              : 'border-white/50 bg-black/25 text-white backdrop-blur hover:bg-black/40'
          }`}
          aria-label="选择"
        >
          {selected && (
            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M3.5 8.2l3 3 6-6.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
      </div>

      <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100" ref={menuRef}>
        <button
          onClick={(e) => {
            e.stopPropagation();
            void copy(image.links.url, '链接');
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md bg-black/30 text-white backdrop-blur transition hover:bg-black/50"
          title="复制链接"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="5.5" y="5.5" width="7" height="7" rx="1.4" />
            <path d="M10.5 5.5V4.2A1.2 1.2 0 0 0 9.3 3H4.2A1.2 1.2 0 0 0 3 4.2v5.1a1.2 1.2 0 0 0 1.2 1.2h1.3" strokeLinecap="round" />
          </svg>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setQrOpen(true);
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md bg-black/30 text-white backdrop-blur transition hover:bg-black/50"
          title="二维码"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor">
            <path d="M2 2h5v5H2V2Zm1.5 1.5v2h2v-2h-2ZM9 2h5v5H9V2Zm1.5 1.5v2h2v-2h-2ZM2 9h5v5H2V9Zm1.5 1.5v2h2v-2h-2ZM9 9h2v2H9V9Zm3 0h2v2h-2V9Zm-3 3h2v2H9v-2Zm3 0h2v2h-2v-2Z" />
          </svg>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setMenu((v) => !v);
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md bg-black/30 text-white backdrop-blur transition hover:bg-black/50"
          title="更多"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor">
            <circle cx="4" cy="8" r="1.1" />
            <circle cx="8" cy="8" r="1.1" />
            <circle cx="12" cy="8" r="1.1" />
          </svg>
        </button>

        {menu && (
          <div
            className="absolute right-0 top-8 w-[164px] animate-scale-in overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-[0_16px_40px_-12px_rgba(20,20,30,0.3)]"
            onClick={(e) => e.stopPropagation()}
          >
            <MenuItem onClick={() => void copy(image.links.url, '链接')}>复制直链</MenuItem>
            <MenuItem onClick={() => void copy(image.links.markdown, 'Markdown')}>复制 Markdown</MenuItem>
            <MenuItem onClick={() => void copy(image.links.html, 'HTML')}>复制 HTML</MenuItem>
            <div className="my-1 h-px bg-line-soft" />
            <MenuItem danger onClick={() => void remove()}>
              {trash ? '彻底删除' : '移入回收站'}
            </MenuItem>
          </div>
        )}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 p-3 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
        <div className="truncate text-[12px] font-medium text-white">{image.filename}</div>
        <div className="mt-0.5 text-[10.5px] text-white/70">
          {image.width}×{image.height} · {formatBytes(image.size)}
        </div>
      </div>
    </div>

    {qrOpen && (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-5 backdrop-blur-sm animate-fade"
        onClick={() => setQrOpen(false)}
      >
        <div
          className="animate-scale-in rounded-2xl border border-line bg-surface p-6 text-center shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <h3 className="text-[15px] font-semibold">扫码打开图片</h3>
          <p className="mt-1 text-[11.5px] text-muted">{image.filename}</p>
          <div className="mt-4 rounded-xl bg-white p-3">
            <QrCode text={image.links.url} size={200} />
          </div>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => void downloadQrCode(image.links.url, `qr-${image.filename.replace(/\.[^.]+$/, '')}.png`)}
              className="btn-outline h-9 flex-1 text-[12.5px]"
            >
              下载二维码
            </button>
            <button onClick={() => setQrOpen(false)} className="btn-primary h-9 flex-1 text-[12.5px]">
              关闭
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}

function MenuItem({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`block w-full px-3 py-1.5 text-left text-[12.5px] transition hover:bg-black/[0.04] ${
        danger ? 'text-danger' : 'text-ink-soft hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

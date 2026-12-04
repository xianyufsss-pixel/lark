'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatBytes, formatDate } from '@/lib/utils';
import { toast } from '@/lib/toast';

type Row = {
  id: number;
  filename: string;
  thumb_url: string;
  url: string;
  size: number;
  width: number;
  height: number;
  is_public: boolean;
  created_at: number;
  owner: { id: number; name: string; email: string; is_guest: boolean } | null;
};

type Meta = { current_page: number; last_page: number; total: number };

type UserBrief = { id: number; name: string; email: string; is_guest: boolean };

export function AdminImagesPanel() {
  const [rows, setRows] = useState<Row[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [users, setUsers] = useState<UserBrief[]>([]);
  const [userId, setUserId] = useState('');
  const [q, setQ] = useState('');
  const [trash, setTrash] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/v2/admin/users', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setUsers(json.data.data ?? []);
    })();
  }, []);

  const load = useCallback(async (p: number, uid: string, keyword: string, isTrash: boolean) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ scope: 'all', page: String(p), per_page: '40' });
      if (uid) sp.set('user_id', uid);
      if (keyword) sp.set('q', keyword);
      if (isTrash) sp.set('trash', '1');
      const res = await fetch(`/api/v2/images?${sp.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '加载失败');
      setRows(json.data.data);
      setMeta(json.data.meta);
      setSelected(new Set());
    } catch (err) {
      toast(err instanceof Error ? err.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(page, userId, q, trash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, userId, trash]);

  async function removeSelected(force: boolean) {
    if (selected.size === 0) return;
    const label = force ? '彻底删除' : '移入回收站';
    if (!window.confirm(`确定${label}选中的 ${selected.size} 张图片？`)) return;
    try {
      const res = await fetch('/api/v2/images?scope=all', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...selected], force }),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '操作失败');
      toast(`${label} ${selected.size} 张`);
      void load(page, userId, q, trash);
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  }

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={userId}
          onChange={(e) => {
            setUserId(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px] outline-none focus:border-accent/50"
        >
          <option value="">全部用户</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.is_guest ? '游客' : u.name}（{u.email}）
            </option>
          ))}
        </select>

        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            void load(1, userId, q, trash);
          }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="文件名"
            className="h-8 w-[130px] rounded-lg border border-line bg-surface px-2.5 text-[12px] outline-none focus:border-accent/50"
          />
          <button type="submit" className="btn-outline h-8 px-2.5 text-[12px]">
            搜索
          </button>
        </form>

        <label className="flex items-center gap-1.5 text-[12px] text-ink-soft">
          <input
            type="checkbox"
            checked={trash}
            onChange={(e) => {
              setTrash(e.target.checked);
              setPage(1);
            }}
            className="h-3.5 w-3.5 accent-[#5b54ff]"
          />
          回收站
        </label>

        <span className="text-[11px] text-muted">共 {meta?.total ?? 0} 张</span>

        {selected.size > 0 && (
          <div className="ml-auto flex items-center gap-1.5">
            <span className="text-[11.5px] text-muted">已选 {selected.size} 张</span>
            <button onClick={() => void removeSelected(false)} className="btn-outline h-8 px-2.5 text-[11.5px]">
              移入回收站
            </button>
            <button
              onClick={() => void removeSelected(true)}
              className="h-8 rounded-lg bg-[#c53030] px-2.5 text-[11.5px] text-white transition hover:brightness-110"
            >
              彻底删除
            </button>
          </div>
        )}
      </div>

      <div className="card overflow-hidden">
        {loading && rows.length === 0 && <div className="skeleton m-4 h-[240px] rounded-xl" />}
        {!loading && rows.length === 0 && (
          <p className="px-4 py-14 text-center text-[12px] text-muted">没有图片。</p>
        )}

        <div className="divide-y divide-line-soft">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center gap-3 px-3 py-2">
              <input
                type="checkbox"
                checked={selected.has(r.id)}
                onChange={() => toggle(r.id)}
                className="h-3.5 w-3.5 shrink-0 accent-[#5b54ff]"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={r.thumb_url}
                alt=""
                className="h-10 w-10 shrink-0 rounded-md object-cover ring-1 ring-black/5"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium">{r.filename}</div>
                <div className="truncate text-[10.5px] text-muted">
                  {formatBytes(r.size)} · {r.width}×{r.height}
                  {!r.is_public && <span className="ml-1.5 text-[#b06a1f]">私有</span>}
                </div>
              </div>
              <div className="hidden w-[130px] shrink-0 truncate text-[11px] text-ink-soft sm:block">
                {r.owner ? (r.owner.is_guest ? '游客上传' : r.owner.name) : '—'}
              </div>
              <div className="w-[110px] shrink-0 text-right text-[10.5px] tabular-nums text-muted">
                {formatDate(r.created_at)}
              </div>
              <a
                href={`/p/${r.id}`}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 rounded-md px-2 py-1 text-[11px] text-ink-soft transition hover:bg-black/5"
              >
                查看
              </a>
            </div>
          ))}
        </div>

        {meta && meta.last_page > 1 && (
          <div className="flex items-center justify-between border-t border-line-soft px-4 py-3">
            <span className="text-[11px] text-muted">
              第 {meta.current_page} / {meta.last_page} 页
            </span>
            <div className="flex gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-line px-2.5 py-1 text-[11.5px] disabled:opacity-40"
              >
                上一页
              </button>
              <button
                disabled={page >= meta.last_page}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-line px-2.5 py-1 text-[11.5px] disabled:opacity-40"
              >
                下一页
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

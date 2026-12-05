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
  review_status: 'approved' | 'pending' | 'rejected';
  views: number;
  original_size: number;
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
  const [review, setReview] = useState('');
  const [pending, setPending] = useState(0);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameTpl, setRenameTpl] = useState('IMG_{n}');
  const [renameStart, setRenameStart] = useState('1');
  const [renameBusy, setRenameBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/v2/admin/users', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setUsers(json.data.data ?? []);
    })();
  }, []);

  const load = useCallback(async (p: number, uid: string, keyword: string, isTrash: boolean, rev: string) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ scope: 'all', page: String(p), per_page: '40' });
      if (uid) sp.set('user_id', uid);
      if (keyword) sp.set('q', keyword);
      if (isTrash) sp.set('trash', '1');
      if (rev) sp.set('review', rev);
      const res = await fetch(`/api/v2/images?${sp.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '加载失败');
      setRows(json.data.data);
      setMeta(json.data.meta);
      setSelected(new Set());
      const cnt = await fetch('/api/v2/admin/images/review', { cache: 'no-store' })
        .then((r) => r.json())
        .catch(() => null);
      if (cnt?.status === 'success') setPending(cnt.data.pending);
    } catch (err) {
      toast(err instanceof Error ? err.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(page, userId, q, trash, review);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, userId, trash, review]);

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
      void load(page, userId, q, trash, review);
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  }

  async function renameSelected() {
    if (selected.size === 0) return;
    if (!renameTpl.trim()) return toast('请填写命名模板', 'error');
    setRenameBusy(true);
    try {
      const res = await fetch('/api/v2/admin/images/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...selected], template: renameTpl, start: Number(renameStart) || 1 }),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '重命名失败');
      toast(`已重命名 ${json.data.updated} 张（外链不变）`);
      setRenameOpen(false);
      void load(page, userId, q, trash, review);
    } catch (err) {
      toast(err instanceof Error ? err.message : '重命名失败', 'error');
    } finally {
      setRenameBusy(false);
    }
  }

  async function reviewSelected(action: 'approve' | 'reject') {
    if (selected.size === 0) return;
    const label = action === 'approve' ? '通过' : '拒绝';
    try {
      const res = await fetch('/api/v2/admin/images/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...selected], action }),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '操作失败');
      toast(`已${label} ${json.data.updated} 张`);
      void load(page, userId, q, trash, review);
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
            void load(1, userId, q, trash, review);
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

        <select
          value={review}
          onChange={(e) => {
            setReview(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px] outline-none focus:border-accent/50"
        >
          <option value="">全部状态</option>
          <option value="pending">待审核{pending > 0 ? `（${pending}）` : ''}</option>
          <option value="approved">已通过</option>
          <option value="rejected">已拒绝</option>
        </select>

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
            <button
              onClick={() => void reviewSelected('approve')}
              className="h-8 rounded-lg bg-[#2f7a4f] px-2.5 text-[11.5px] text-white transition hover:brightness-110"
            >
              通过并公开
            </button>
            <button onClick={() => void reviewSelected('reject')} className="btn-outline h-8 px-2.5 text-[11.5px]">
              拒绝
            </button>
            <button onClick={() => setRenameOpen(true)} className="btn-outline h-8 px-2.5 text-[11.5px]">
              批量重命名
            </button>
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
                  {r.original_size > r.size && (
                    <span className="ml-1.5 text-[#2f7a4f]">
                      省 {Math.round((1 - r.size / r.original_size) * 100)}%
                    </span>
                  )}
                  {r.views > 0 && <span className="ml-1.5">{r.views} 次浏览</span>}
                  {r.review_status === 'pending' && (
                    <span className="ml-1.5 rounded bg-[#fdf1dd] px-1 py-px text-[10px] text-[#96631a]">待审核</span>
                  )}
                  {r.review_status === 'rejected' && (
                    <span className="ml-1.5 rounded bg-[#fbeaea] px-1 py-px text-[10px] text-[#a33]">已拒绝</span>
                  )}
                  {r.review_status === 'approved' && !r.is_public && (
                    <span className="ml-1.5 text-[#b06a1f]">私有</span>
                  )}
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

      {renameOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setRenameOpen(false)}>
          <div className="card w-full max-w-[420px] p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-[15px] font-medium">批量重命名</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              将选中的 {selected.size} 张图片按模板重命名。只改显示名称，外链不受影响。
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-muted">命名模板</label>
                <input
                  value={renameTpl}
                  onChange={(e) => setRenameTpl(e.target.value)}
                  className="input h-10 w-full text-[12.5px]"
                  placeholder="如 旅行_{n} 或 {name}_副本"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  占位符：<code className="font-mono">{'{name}'}</code> 原名 · <code className="font-mono">{'{n}'}</code> 序号 · <code className="font-mono">{'{ext}'}</code> 扩展名。序号从下方数字开始。
                </p>
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-muted">起始序号</label>
                <input
                  type="number"
                  min={1}
                  value={renameStart}
                  onChange={(e) => setRenameStart(e.target.value)}
                  className="input h-10 w-24 text-center text-[12.5px]"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setRenameOpen(false)} className="btn-ghost h-9 px-4 text-[12.5px]">取消</button>
              <button onClick={() => void renameSelected()} disabled={renameBusy} className="btn-primary h-9 px-4 text-[12.5px] disabled:opacity-50">
                {renameBusy ? '处理中…' : '确认重命名'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

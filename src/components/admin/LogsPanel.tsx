'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatDate } from '@/lib/utils';
import { toast } from '@/lib/toast';

type LogRow = {
  id: number;
  action: string;
  target: string;
  ip: string;
  created_at: number;
  user: { id: number; name: string; email: string } | null;
};

type Meta = { current_page: number; last_page: number; total: number; per_page: number };

const ACTION_LABELS: Record<string, string> = {
  upload: '上传',
  guest_upload: '游客上传',
  'image.delete': '删除图片',
  'image.purge': '彻底删除',
  'auth.login': '登录',
  'auth.login_failed': '登录失败',
  'auth.register': '注册',
  'auth.logout': '退出',
  'admin.user.update': '修改用户',
  'admin.user.delete': '删除用户',
  'admin.settings': '修改设置',
  'admin.storage': '存储变更',
  'report.handle': '处理举报',
  cleanup: '过期清理',
};

const TONE: Record<string, string> = {
  'auth.login_failed': 'bg-[#fdecee] text-[#b02a37]',
  'image.purge': 'bg-[#fdecee] text-[#b02a37]',
  'admin.user.delete': 'bg-[#fdecee] text-[#b02a37]',
  upload: 'bg-[#eef4ff] text-[#2b5fd9]',
  guest_upload: 'bg-[#eef4ff] text-[#2b5fd9]',
};

export function LogsPanel() {
  const [rows, setRows] = useState<LogRow[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [actions, setActions] = useState<{ action: string; count: number }[]>([]);
  const [action, setAction] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (p: number, act: string, keyword: string) => {
      setLoading(true);
      try {
        const sp = new URLSearchParams({ page: String(p), per_page: '50', action: act });
        if (keyword) sp.set('q', keyword);
        const res = await fetch(`/api/v2/admin/logs?${sp.toString()}`, { cache: 'no-store' });
        const json = await res.json();
        if (json.status !== 'success') throw new Error(json.message || '加载失败');
        setRows(json.data.data);
        setMeta(json.data.meta);
        setActions(json.data.actions ?? []);
      } catch (err) {
        toast(err instanceof Error ? err.message : '加载失败', 'error');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load(page, action, q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, action]);

  const total = meta?.total ?? 0;

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-4 py-3">
          <div className="flex flex-wrap gap-1">
            {[{ action: 'all', count: actions.reduce((s, a) => s + a.count, 0) }, ...actions].map((a) => (
              <button
                key={a.action}
                onClick={() => {
                  setAction(a.action);
                  setPage(1);
                }}
                className={`rounded-full px-2.5 py-1 text-[11.5px] transition ${
                  action === a.action
                    ? 'bg-ink text-white'
                    : 'bg-[#f3f1ec] text-ink-soft hover:bg-[#ebe8e1]'
                }`}
              >
                {a.action === 'all' ? '全部' : ACTION_LABELS[a.action] || a.action}
                <span className={`ml-1.5 tabular-nums ${action === a.action ? 'text-white/60' : 'text-muted'}`}>
                  {a.count}
                </span>
              </button>
            ))}
          </div>

          <form
            className="ml-auto flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              void load(1, action, q);
            }}
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜目标或 IP"
              className="h-8 w-[150px] rounded-lg border border-line bg-surface px-2.5 text-[12px] outline-none focus:border-accent/50"
            />
            <button type="submit" className="btn-outline h-8 px-3 text-[12px]">
              搜索
            </button>
          </form>
        </div>

        <div className="divide-y divide-line-soft">
          {loading && rows.length === 0 && <div className="skeleton m-4 h-[200px] rounded-xl" />}

          {!loading && rows.length === 0 && (
            <p className="px-4 py-12 text-center text-[12px] text-muted">没有匹配的记录。</p>
          )}

          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                  TONE[r.action] || 'bg-[#f3f1ec] text-ink-soft'
                }`}
              >
                {ACTION_LABELS[r.action] || r.action}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink-soft">
                <span className="font-medium text-ink">{r.user ? r.user.name : '未登录'}</span>
                {r.user?.email && <span className="ml-1 text-[10.5px] text-muted">{r.user.email}</span>}
                {r.target && r.target !== r.user?.email && (
                  <span className="ml-1.5 text-muted">· {r.target}</span>
                )}
              </span>
              <span className="shrink-0 font-mono text-[10.5px] text-muted">{r.ip || '—'}</span>
              <span className="w-[128px] shrink-0 text-right text-[10.5px] tabular-nums text-muted">
                {formatDate(r.created_at)}
              </span>
            </div>
          ))}
        </div>

        {meta && meta.last_page > 1 && (
          <div className="flex items-center justify-between border-t border-line-soft px-4 py-3">
            <span className="text-[11px] text-muted">
              共 {total} 条 · 第 {meta.current_page} / {meta.last_page} 页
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

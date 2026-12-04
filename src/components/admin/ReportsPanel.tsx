'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatDate } from '@/lib/utils';
import { toast } from '@/lib/toast';

type Row = {
  id: number;
  reason: string;
  detail: string;
  ip: string;
  status: string;
  created_at: number;
  author: string;
  image: {
    id: number;
    filename: string;
    thumb_url: string;
    url: string;
    width: number;
    height: number;
    size: number;
  } | null;
};

const REASON_LABEL: Record<string, string> = {
  copyright: '侵犯版权',
  porn: '色情低俗',
  violence: '暴力血腥',
  spam: '广告垃圾',
  other: '其他',
};

export function ReportsPanel() {
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async (s: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v2/admin/reports?status=${s}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '加载失败');
      setRows(json.data.data);
    } catch (err) {
      toast(err instanceof Error ? err.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(status);
  }, [status, load]);

  async function handle(id: number, action: 'takedown' | 'reject') {
    setBusy(id);
    try {
      const res = await fetch('/api/v2/admin/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '操作失败');
      toast(action === 'takedown' ? '已下架该图片' : '已驳回举报');
      void load(status);
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5">
        {[
          ['pending', '待处理'],
          ['resolved', '已下架'],
          ['rejected', '已驳回'],
          ['all', '全部'],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setStatus(key)}
            className={`rounded-full px-3 py-1.5 text-[11.5px] transition ${
              status === key ? 'bg-ink text-white' : 'bg-[#f3f1ec] text-ink-soft hover:bg-[#ebe8e1]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        {loading && rows.length === 0 && <div className="skeleton m-4 h-[220px] rounded-xl" />}
        {!loading && rows.length === 0 && (
          <p className="px-4 py-14 text-center text-[12px] text-muted">
            {status === 'pending' ? '没有待处理的举报。' : '暂无记录。'}
          </p>
        )}

        <div className="divide-y divide-line-soft">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              {r.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={r.image.thumb_url}
                  alt=""
                  className="h-12 w-12 shrink-0 rounded-md object-cover ring-1 ring-black/5"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-[#f3f1ec] text-[10px] text-muted">
                  已删除
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#fdecee] px-1.5 py-0.5 text-[10px] text-[#b02a37]">
                    {REASON_LABEL[r.reason] || r.reason}
                  </span>
                  <span className="truncate text-[12px] font-medium">{r.image?.filename ?? '—'}</span>
                  <span className="shrink-0 text-[10.5px] text-muted">by {r.author}</span>
                </div>
                <div className="mt-0.5 truncate text-[10.5px] text-muted">
                  {r.detail || '无补充说明'} · IP {r.ip || '—'} · {formatDate(r.created_at)}
                </div>
              </div>

              {status === 'pending' ? (
                <div className="flex shrink-0 gap-1.5">
                  <button
                    onClick={() => void handle(r.id, 'takedown')}
                    disabled={busy === r.id}
                    className="rounded-lg bg-[#c53030] px-2.5 py-1.5 text-[11px] text-white transition hover:brightness-110 disabled:opacity-50"
                  >
                    下架图片
                  </button>
                  <button
                    onClick={() => void handle(r.id, 'reject')}
                    disabled={busy === r.id}
                    className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-soft transition hover:bg-black/[0.03] disabled:opacity-50"
                  >
                    驳回
                  </button>
                </div>
              ) : (
                <span className="shrink-0 text-[10.5px] text-muted">
                  {r.status === 'resolved' ? '已下架' : '已驳回'}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

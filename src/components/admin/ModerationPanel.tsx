'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatDate } from '@/lib/utils';
import { toast } from '@/lib/toast';

type Row = {
  id: number;
  image_id: number;
  label: string;
  score: number;
  provider: string;
  detail: string;
  action: string;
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

const LABEL_STYLE: Record<string, { text: string; cls: string }> = {
  block: { text: '违规', cls: 'bg-red-50 text-red-600' },
  review: { text: '疑似违规', cls: 'bg-amber-50 text-amber-600' },
  pass: { text: '正常', cls: 'bg-emerald-50 text-emerald-600' },
};

const ACTION_LABEL: Record<string, string> = {
  pending: '待处理',
  rejected: '已拒绝',
  approved: '已放行',
  released: '已放行',
  deleted: '已删除',
};

export function ModerationPanel() {
  const [rows, setRows] = useState<Row[]>([]);
  const [level, setLevel] = useState('violation');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async (l: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v2/admin/moderations?level=${l}`, { cache: 'no-store' });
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
    void load(level);
  }, [level, load]);

  async function handle(id: number, action: 'release' | 'reject' | 'delete') {
    if (action === 'delete' && !confirm('确定删除该图片？图片将立即失效。')) return;
    setBusy(id);
    try {
      const res = await fetch('/api/v2/admin/moderations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '操作失败');
      toast(action === 'release' ? '已放行该图片' : action === 'reject' ? '已标记为拒绝' : '已删除图片');
      void load(level);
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
          ['violation', '违规与疑似'],
          ['all', '全部审核记录'],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setLevel(key)}
            className={`rounded-full px-3 py-1.5 text-[11.5px] transition ${
              level === key ? 'bg-ink text-white' : 'bg-[#f3f1ec] text-ink-soft hover:bg-[#ebe8e1]'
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
            {level === 'violation' ? '没有违规记录，内容审核运行正常。' : '暂无审核记录。'}
          </p>
        )}

        <div className="divide-y divide-line-soft">
          {rows.map((r) => {
            const style = LABEL_STYLE[r.label] ?? LABEL_STYLE.pass;
            const done = r.action === 'released' || r.action === 'deleted';
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                {r.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.image.thumb_url} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover ring-1 ring-black/5" />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-[#f3f1ec] text-[10px] text-muted">已删除</div>
                )}
                <div className="min-w-[180px] flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${style.cls}`}>{style.text}</span>
                    <span className="text-[12px] font-medium">{r.image?.filename || `#${r.image_id}`}</span>
                    <span className="text-[10.5px] text-muted">风险分 {r.score}</span>
                    <span className="rounded bg-[#f3f1ec] px-1.5 py-0.5 text-[9.5px] text-muted">{r.provider}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 text-[10.5px] text-muted">
                    <span>上传者：{r.author}</span>
                    <span>{formatDate(r.created_at)}</span>
                    <span className="max-w-[320px] truncate">{r.detail || '—'}</span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="mr-1 text-[10.5px] text-muted">{ACTION_LABEL[r.action] || '待处理'}</span>
                  {r.image && !done && (
                    <>
                      <button
                        disabled={busy === r.id}
                        onClick={() => void handle(r.id, 'release')}
                        className="btn-outline px-2.5 py-1 text-[11px] disabled:opacity-50"
                      >
                        放行
                      </button>
                      <button
                        disabled={busy === r.id}
                        onClick={() => void handle(r.id, 'reject')}
                        className="btn-outline px-2.5 py-1 text-[11px] disabled:opacity-50"
                      >
                        拒绝
                      </button>
                      <button
                        disabled={busy === r.id}
                        onClick={() => void handle(r.id, 'delete')}
                        className="btn-ghost px-2 py-1 text-[11px] text-danger hover:bg-danger/5 disabled:opacity-50"
                      >
                        删除图片
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

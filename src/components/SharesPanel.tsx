'use client';

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { Section, EmptyHint } from './admin/ui';

type ShareRow = {
  id: number;
  token: string;
  url: string;
  image_id: number | null;
  album_id: number | null;
  has_password: boolean;
  expires_at: number | null;
  max_views: number;
  views: number;
  enabled: boolean;
  state: 'ok' | 'disabled' | 'expired' | 'exhausted';
  created_at: number;
  title: string;
  thumb: string;
};

const STATE_STYLE: Record<ShareRow['state'], string> = {
  ok: 'bg-[#eaf6ef] text-[#2b7a54]',
  disabled: 'bg-[#f3f1ec] text-muted',
  expired: 'bg-[#fdf1e8] text-[#a5612a]',
  exhausted: 'bg-[#fdf1e8] text-[#a5612a]',
};

const STATE_TEXT: Record<ShareRow['state'], string> = {
  ok: '生效中',
  disabled: '已停用',
  expired: '已过期',
  exhausted: '次数用尽',
};

export function SharesPanel() {
  const [rows, setRows] = useState<ShareRow[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    const res = await fetch('/api/v2/shares', { cache: 'no-store' });
    const json = await res.json();
    if (json.status === 'success') setRows(json.data);
    else toast(json.message || '加载分享失败', 'error');
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function patch(id: number, body: Record<string, unknown>) {
    const res = await fetch(`/api/v2/shares/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '操作失败', 'error');
    await load();
  }

  async function remove(row: ShareRow) {
    if (!confirm('删除这条分享链接？已发出的链接会立刻失效。')) return;
    const res = await fetch(`/api/v2/shares/${row.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '删除失败', 'error');
    toast('已删除');
    await load();
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast('链接已复制');
    } catch {
      toast('复制失败，请手动选择链接', 'error');
    }
  }

  if (loading) {
    return (
      <div className="space-y-2">
        <div className="skeleton h-20 rounded-2xl" />
        <div className="skeleton h-20 rounded-2xl" />
      </div>
    );
  }

  return (
    <Section
      title="分享链接"
      description="分享图片或相册时生成的对外链接。可加访问密码、有效期与访问次数上限。"
    >
      {rows.length === 0 ? (
        <EmptyHint>
          还没有分享链接。打开任意图片的详情，点击「分享」即可生成；相册也可以整本分享。
        </EmptyHint>
      ) : (
        <div className="space-y-2.5">
          {rows.map((row) => (
            <div key={row.id} className="flex items-center gap-3 rounded-xl border border-line-soft p-3">
              {row.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={row.thumb}
                  alt={row.title}
                  className="h-14 w-14 shrink-0 rounded-lg object-cover"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[#f2f0ea] text-muted">
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.4">
                    <path d="M3 5.8A1.8 1.8 0 0 1 4.8 4h3l1.6 2h5.8A1.8 1.8 0 0 1 17 7.8v6.4A1.8 1.8 0 0 1 15.2 16H4.8A1.8 1.8 0 0 1 3 14.2V5.8Z" />
                  </svg>
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[12.5px] font-medium">{row.title || '未命名'}</span>
                  <span className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-medium ${STATE_STYLE[row.state]}`}>
                    {STATE_TEXT[row.state]}
                  </span>
                  {row.album_id && <span className="chip px-1.5 py-0.5 text-[9.5px]">相册</span>}
                  {row.has_password && <span className="chip px-1.5 py-0.5 text-[9.5px]">密码</span>}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-[10.5px] text-muted">
                  <span>访问 {row.views} 次{row.max_views > 0 ? ` / ${row.max_views}` : ''}</span>
                  <span>
                    {row.expires_at
                      ? `到期 ${new Date(row.expires_at).toISOString().slice(0, 10)}`
                      : '长期有效'}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button onClick={() => void copy(row.url)} className="btn-outline px-2.5 py-1.5 text-[11px]">
                  复制
                </button>
                <button
                  onClick={() => void patch(row.id, { enabled: !row.enabled })}
                  className="btn-ghost px-2 py-1.5 text-[11px]"
                >
                  {row.enabled ? '停用' : '启用'}
                </button>
                <button
                  onClick={() => void remove(row)}
                  className="btn-ghost px-2 py-1.5 text-[11px] text-danger hover:bg-danger/5"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

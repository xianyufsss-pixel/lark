'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatDate } from '@/lib/utils';

type Hook = { id: number; url: string; events: string; enabled: boolean; has_secret: boolean; last_status: number | null; last_at: number | null };
type HookLog = { id: number; webhook_id: number; event: string; status: number | null; error: string; created_at: number };
type ApiLog = { id: number; user_id: number | null; method: string; path: string; status: number; ip: string; created_at: number };

export function WebhookPanel() {
  const [tab, setTab] = useState<'hooks' | 'logs'>('hooks');
  const [hooks, setHooks] = useState<Hook[]>([]);
  const [hookLogs, setHookLogs] = useState<HookLog[]>([]);
  const [apiLogs, setApiLogs] = useState<ApiLog[]>([]);
  const [stats, setStats] = useState({ total: 0, errors: 0 });
  const [topPaths, setTopPaths] = useState<{ path: string; count: number }[]>([]);
  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [events, setEvents] = useState('*');

  const load = useCallback(async () => {
    try {
      const [h, a] = await Promise.all([
        fetch('/api/v2/admin/webhooks', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/v2/admin/api-logs', { cache: 'no-store' }).then((r) => r.json()),
      ]);
      if (h.status === 'success') {
        setHooks(h.data.data);
        setHookLogs(h.data.logs);
      }
      if (a.status === 'success') {
        setApiLogs(a.data.data);
        setStats(a.data.stats);
        setTopPaths(a.data.top_paths);
      }
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function add() {
    if (!url.trim()) return toast('请填写 Webhook 地址', 'error');
    const res = await fetch('/api/v2/admin/webhooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, secret, events }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '添加失败', 'error');
    setUrl('');
    setSecret('');
    toast('Webhook 已添加');
    void load();
  }

  async function del(id: number) {
    if (!window.confirm('删除这个 Webhook？')) return;
    const res = await fetch(`/api/v2/admin/webhooks?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '删除失败', 'error');
    toast('已删除');
    void load();
  }

  return (
    <div>
      <h1 className="text-[24px] font-semibold tracking-tight">Webhook 与 API 日志</h1>
      <p className="mt-1 text-[13px] text-muted">事件推送到外部系统，查看接口调用统计。</p>
      <div className="mt-6 flex gap-1 border-b border-line">
        {([['hooks', 'Webhook'], ['logs', 'API 日志']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`relative px-3.5 py-2.5 text-[13px] ${tab === k ? 'text-ink' : 'text-muted hover:text-ink-soft'}`}>
            {label}
            {tab === k && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ink" />}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === 'hooks' && (
          <div className="space-y-4">
            <section className="card p-5">
              <h2 className="text-[13px] font-medium">添加 Webhook</h2>
              <p className="mt-1 text-[11.5px] text-muted">
                事件：image.uploaded / image.deleted / image.reviewed / user.registered / share.created / order.paid，多个用逗号分隔，* 表示全部。
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input className="input h-9 sm:col-span-2" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/webhook" />
                <input className="input h-9" value={events} onChange={(e) => setEvents(e.target.value)} placeholder="* 或事件列表" />
                <input type="password" className="input h-9" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="签名密钥（可选）" />
              </div>
              <button onClick={() => void add()} className="btn-primary mt-3 h-9 px-4 text-[12.5px]">添加</button>
            </section>

            <section className="card divide-y divide-line-soft overflow-hidden">
              {hooks.length === 0 && <p className="p-8 text-center text-[12.5px] text-muted">暂无 Webhook</p>}
              {hooks.map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-medium">{h.url}</div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {h.events} · {h.has_secret ? '已签名' : '无签名'}
                      {h.last_status ? ` · 最近 ${h.last_status}` : ''}
                    </div>
                  </div>
                  <button onClick={() => void del(h.id)} className="shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] text-danger hover:bg-danger-soft">删除</button>
                </div>
              ))}
            </section>

            {hookLogs.length > 0 && (
              <section className="card p-5">
                <h3 className="text-[13px] font-medium">最近投递</h3>
                <div className="mt-3 divide-y divide-line-soft">
                  {hookLogs.slice(0, 10).map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-3 py-2 text-[11.5px]">
                      <span>{l.event}</span>
                      <span className={l.status && l.status < 400 ? 'text-accent' : 'text-danger'}>
                        {l.error || `HTTP ${l.status}`} · {formatDate(l.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {tab === 'logs' && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="card p-4">
                <div className="text-[11.5px] text-muted">总调用</div>
                <div className="mt-1 text-[22px] font-semibold tabular-nums">{stats.total}</div>
              </div>
              <div className="card p-4">
                <div className="text-[11.5px] text-muted">错误数</div>
                <div className="mt-1 text-[22px] font-semibold tabular-nums text-danger">{stats.errors}</div>
              </div>
              <div className="card p-4">
                <div className="text-[11.5px] text-muted">热门接口</div>
                <div className="mt-1 truncate text-[12px]">{topPaths[0]?.path || '—'}</div>
              </div>
            </div>
            <section className="card divide-y divide-line-soft overflow-hidden">
              {apiLogs.length === 0 && <p className="p-8 text-center text-[12.5px] text-muted">暂无调用记录</p>}
              {apiLogs.slice(0, 50).map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[11.5px]">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="rounded bg-[#efede7] px-1.5 py-0.5 font-mono text-[10px]">{l.method}</span>
                    <span className="truncate font-mono">{l.path}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className={l.status < 400 ? 'text-muted' : 'text-danger'}>{l.status}</span>
                    <span className="text-muted">{formatDate(l.created_at)}</span>
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatDate } from '@/lib/utils';

type Ticket = { id: number; subject: string; status: string; updated_at: number; user: { name: string; email: string } | null };
type Feedback = { id: number; content: string; contact: string; status: string; created_at: number };
type Page = { id: number; slug: string; title: string; content: string; enabled: boolean; show_in_nav: boolean };

export function SupportPanel() {
  const [tab, setTab] = useState<'tickets' | 'feedback' | 'pages'>('tickets');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [detail, setDetail] = useState<{ ticket: Ticket; messages: { id: number; body: string; is_admin: number; created_at: number; user_name: string | null }[] } | null>(null);
  const [reply, setReply] = useState('');
  const [newPage, setNewPage] = useState({ slug: '', title: '', content: '' });

  const load = useCallback(async () => {
    try {
      const [t, f, p] = await Promise.all([
        fetch('/api/v2/admin/tickets', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/v2/admin/feedback', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/v2/pages', { cache: 'no-store' }).then((r) => r.json()),
      ]);
      if (t.status === 'success') setTickets(t.data.data);
      if (f.status === 'success') setFeedbacks(f.data.data);
      // pages 公开接口只返回 slug/title，管理详情需要单独接口；这里用简表
      if (p.status === 'success') setPages((prev) => prev.length ? prev : p.data.data.map((x: { slug: string; title: string }) => ({ slug: x.slug, title: x.title } as Page)));
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function openTicket(id: number) {
    const res = await fetch(`/api/v2/tickets/${id}`, { cache: 'no-store' });
    const json = await res.json();
    if (json.status === 'success') setDetail(json.data);
  }

  async function sendReply() {
    if (!detail || !reply.trim()) return;
    const res = await fetch(`/api/v2/tickets/${detail.ticket.id}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: reply }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '回复失败', 'error');
    setReply('');
    void openTicket(detail.ticket.id);
  }

  async function closeTicket(id: number) {
    const res = await fetch('/api/v2/admin/tickets', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: 'closed' }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '操作失败', 'error');
    setDetail(null);
    toast('工单已关闭');
    void load();
  }

  async function createPage() {
    if (!newPage.slug || !newPage.title) return toast('请填写路径与标题', 'error');
    const res = await fetch('/api/v2/pages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newPage, enabled: true, show_in_nav: true }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '创建失败', 'error');
    setNewPage({ slug: '', title: '', content: '' });
    toast('页面已创建');
    void load();
  }

  return (
    <div>
      <h1 className="text-[24px] font-semibold tracking-tight">工单与内容</h1>
      <p className="mt-1 text-[13px] text-muted">处理用户工单与反馈，管理独立页面。</p>
      <div className="mt-6 flex gap-1 border-b border-line">
        {([['tickets', '工单'], ['feedback', '反馈'], ['pages', '独立页面']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`relative px-3.5 py-2.5 text-[13px] ${tab === k ? 'text-ink' : 'text-muted hover:text-ink-soft'}`}>
            {label}
            {tab === k && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ink" />}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === 'tickets' && (
          <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            <div className="card divide-y divide-line-soft overflow-hidden">
              {tickets.length === 0 && <p className="p-6 text-center text-[12.5px] text-muted">暂无工单</p>}
              {tickets.map((t) => (
                <button key={t.id} onClick={() => void openTicket(t.id)} className={`block w-full px-4 py-3 text-left transition hover:bg-black/[0.02] ${detail?.ticket.id === t.id ? 'bg-accent-soft/40' : ''}`}>
                  <div className="text-[12.5px] font-medium">{t.subject}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                    <span>{t.user?.name ?? '用户'}</span>
                    <span>{formatDate(t.updated_at)}</span>
                  </div>
                </button>
              ))}
            </div>
            <div className="card p-5">
              {!detail ? (
                <p className="py-16 text-center text-[12.5px] text-muted">选择一条工单查看详情</p>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[15px] font-medium">{detail.ticket.subject}</h3>
                      <p className="mt-1 text-[11.5px] text-muted">{detail.ticket.user?.email ?? ''}</p>
                    </div>
                    <button onClick={() => void closeTicket(detail.ticket.id)} className="btn-outline h-8 px-3 text-[11.5px]">关闭工单</button>
                  </div>
                  <div className="mt-4 max-h-[320px] space-y-3 overflow-y-auto">
                    {detail.messages.map((m) => (
                      <div key={m.id} className={`rounded-lg p-3 text-[12.5px] ${m.is_admin ? 'bg-accent-soft' : 'bg-[#fbfaf7]'}`}>
                        <div className="mb-1 text-[10.5px] text-muted">{m.is_admin ? '管理员' : m.user_name ?? '用户'} · {formatDate(m.created_at)}</div>
                        <div className="whitespace-pre-wrap">{m.body}</div>
                      </div>
                    ))}
                  </div>
                  {detail.ticket.status !== 'closed' && (
                    <div className="mt-4 flex gap-2">
                      <input className="input h-10 flex-1" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="输入回复" />
                      <button onClick={() => void sendReply()} className="btn-primary h-10 px-4 text-[12.5px]">回复</button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'feedback' && (
          <div className="card divide-y divide-line-soft overflow-hidden">
            {feedbacks.length === 0 && <p className="p-8 text-center text-[13px] text-muted">暂无反馈</p>}
            {feedbacks.map((f) => (
              <div key={f.id} className="px-4 py-3">
                <div className="text-[12.5px] whitespace-pre-wrap">{f.content}</div>
                <div className="mt-1 text-[11px] text-muted">{f.contact || '匿名'} · {formatDate(f.created_at)}</div>
              </div>
            ))}
          </div>
        )}

        {tab === 'pages' && (
          <div className="space-y-4">
            <section className="card p-5">
              <h3 className="text-[13px] font-medium">新建页面</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input className="input h-9" value={newPage.slug} onChange={(e) => setNewPage({ ...newPage, slug: e.target.value })} placeholder="路径，如 about" />
                <input className="input h-9" value={newPage.title} onChange={(e) => setNewPage({ ...newPage, title: e.target.value })} placeholder="标题" />
              </div>
              <textarea className="input mt-2 min-h-[80px] resize-y py-2" value={newPage.content} onChange={(e) => setNewPage({ ...newPage, content: e.target.value })} placeholder="正文（支持简单 Markdown）" />
              <button onClick={() => void createPage()} className="btn-primary mt-2 h-9 px-4 text-[12.5px]">创建</button>
            </section>
            <section className="card divide-y divide-line-soft overflow-hidden">
              {pages.map((p) => (
                <div key={p.slug} className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="text-[12.5px] font-medium">{p.title}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted">/pages/{p.slug}</div>
                  </div>
                  <a href={`/pages/${p.slug}`} target="_blank" className="text-[11.5px] text-accent hover:underline">查看</a>
                </div>
              ))}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

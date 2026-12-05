'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatDate } from '@/lib/utils';

type Ticket = { id: number; subject: string; status: string; created_at: number; updated_at: number };
type Message = { id: number; body: string; is_admin: number; created_at: number; user_name: string | null };

export function SupportView() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [active, setActive] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState('');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/api/v2/tickets', { cache: 'no-store' });
    const json = await res.json();
    if (json.status === 'success') setTickets(json.data.data);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function loadDetail(id: number) {
    const res = await fetch(`/api/v2/tickets/${id}`, { cache: 'no-store' });
    const json = await res.json();
    if (json.status === 'success') {
      setActive(id);
      setMessages(json.data.messages);
    } else {
      toast(json.message || '加载失败', 'error');
    }
  }

  async function createTicket() {
    if (!subject.trim() || !message.trim()) return toast('请填写主题和内容', 'error');
    const res = await fetch('/api/v2/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, message }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '提交失败', 'error');
    setSubject('');
    setMessage('');
    toast('工单已提交');
    void load();
  }

  async function sendReply() {
    if (!active || !reply.trim()) return;
    const res = await fetch(`/api/v2/tickets/${active}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: reply }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '回复失败', 'error');
    setReply('');
    void loadDetail(active);
    void load();
  }

  async function sendFeedback() {
    if (!feedback.trim()) return toast('请填写反馈内容', 'error');
    const res = await fetch('/api/v2/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: feedback }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '提交失败', 'error');
    setFeedback('');
    toast('感谢你的反馈');
  }

  return (
    <main className="mx-auto max-w-[900px] px-5 py-10">
      <h1 className="text-[26px] font-semibold tracking-tight">帮助与反馈</h1>
      <p className="mt-1 text-[13px] text-muted">提交工单获取支持，或直接留下你的意见。</p>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="text-[14px] font-medium">新建工单</h2>
          <div className="mt-4 space-y-3">
            <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="问题主题" />
            <textarea
              className="input min-h-[100px] resize-y py-2.5"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="详细描述你遇到的问题"
            />
            <button onClick={() => void createTicket()} className="btn-primary h-9 w-full text-[12.5px]">提交工单</button>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-[14px] font-medium">意见反馈</h2>
          <p className="mt-1 text-[11.5px] text-muted">功能建议、体验问题都欢迎告诉我们。</p>
          <textarea
            className="input mt-4 min-h-[100px] resize-y py-2.5"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="写下你的想法…"
          />
          <button onClick={() => void sendFeedback()} className="btn-outline mt-3 h-9 w-full text-[12.5px]">发送反馈</button>
        </section>
      </div>

      <section className="card mt-6 p-5">
        <h2 className="text-[14px] font-medium">我的工单</h2>
        {tickets.length === 0 ? (
          <p className="py-8 text-center text-[12.5px] text-muted">还没有工单</p>
        ) : (
          <div className="mt-3 divide-y divide-line-soft">
            {tickets.map((t) => (
              <div key={t.id} className="py-2.5">
                <button onClick={() => void loadDetail(t.id)} className="flex w-full items-center justify-between gap-3 text-left">
                  <span className="text-[13px] font-medium">{t.subject}</span>
                  <span className="shrink-0 text-[11px] text-muted">{formatDate(t.updated_at)}</span>
                </button>
                {active === t.id && (
                  <div className="mt-3 rounded-xl bg-[#fbfaf7] p-3">
                    <div className="max-h-[240px] space-y-3 overflow-y-auto">
                      {messages.map((m) => (
                        <div key={m.id} className={`rounded-lg p-2.5 text-[12px] ${m.is_admin ? 'bg-accent-soft' : 'bg-white'}`}>
                          <div className="mb-1 text-[10.5px] text-muted">{m.is_admin ? '管理员' : m.user_name ?? '我'} · {formatDate(m.created_at)}</div>
                          <div className="whitespace-pre-wrap">{m.body}</div>
                        </div>
                      ))}
                    </div>
                    {t.status !== 'closed' && (
                      <div className="mt-3 flex gap-2">
                        <input className="input h-9 flex-1" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="追加回复" />
                        <button onClick={() => void sendReply()} className="btn-primary h-9 px-3 text-[12px]">发送</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

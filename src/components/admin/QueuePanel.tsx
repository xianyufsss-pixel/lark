'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatDate } from '@/lib/utils';

type Job = {
  id: number; type: string; status: string; attempts: number;
  lastError: string; createdAt: number; updatedAt: number;
};
type Stats = { queued: number; running: number; done: number; failed: number };

const STATUS_LABEL: Record<string, string> = {
  queued: '待处理', running: '运行中', done: '已完成', failed: '失败',
};

export function QueuePanel() {
  const [stats, setStats] = useState<Stats>({ queued: 0, running: 0, done: 0, failed: 0 });
  const [recent, setRecent] = useState<Job[]>([]);
  const [newType, setNewType] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/v2/admin/queue', { cache: 'no-store' }).then((r) => r.json());
      if (res.status === 'success') {
        setStats(res.data.stats);
        setRecent(res.data.recent);
      }
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function reclaim() {
    const res = await fetch('/api/v2/admin/queue', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reclaim' }),
    }).then((r) => r.json());
    if (res.status === 'success') {
      toast(`已回收 ${res.data.reclaimed} 个超时任务`);
      void load();
    } else toast(res.message || '操作失败', 'error');
  }

  async function enqueue() {
    if (!newType.trim()) return toast('请填写任务类型', 'error');
    const res = await fetch('/api/v2/admin/queue', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: newType.trim() }),
    }).then((r) => r.json());
    if (res.status === 'success') {
      toast(`任务 #${res.data.id} 已入队`);
      setNewType('');
      void load();
    } else toast(res.message || '入队失败', 'error');
  }

  async function remove(id: number) {
    const res = await fetch(`/api/v2/admin/queue?id=${id}`, { method: 'DELETE' }).then((r) => r.json());
    if (res.status === 'success') { toast('已删除'); void load(); }
    else toast(res.message || '删除失败', 'error');
  }

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <h2 className="text-[14px] font-medium">任务队列</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          基于 SQLite 的轻量队列，Worker 进程独立消费。变体预热、异步审核、AI 标签、Webhook 投递等重活在此排队。
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(['queued', 'running', 'done', 'failed'] as const).map((k) => (
            <div key={k} className="rounded-xl border border-line bg-[#fbfaf7] px-3 py-2.5">
              <div className="text-[11px] text-muted">{STATUS_LABEL[k]}</div>
              <div className="mt-0.5 text-[20px] font-medium">{stats[k] ?? 0}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            className="input h-9 w-44" value={newType}
            onChange={(e) => setNewType(e.target.value)}
            placeholder="任务类型，如 cdn_purge"
          />
          <button className="btn-primary h-9 px-4 text-[12px]" onClick={enqueue}>手动入队</button>
          <button className="btn h-9 px-4 text-[12px]" onClick={reclaim}>回收超时任务</button>
          <button className="btn h-9 px-4 text-[12px]" onClick={() => void load()}>刷新</button>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">最近任务</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">类型</th>
                <th className="py-2 pr-3">状态</th>
                <th className="py-2 pr-3">重试</th>
                <th className="py-2 pr-3">创建时间</th>
                <th className="py-2 pr-3">错误</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 && (
                <tr><td colSpan={7} className="py-6 text-center text-muted">暂无任务</td></tr>
              )}
              {recent.map((j) => (
                <tr key={j.id} className="border-b border-line-soft align-top">
                  <td className="py-2 pr-3 font-mono text-[11px]">#{j.id}</td>
                  <td className="py-2 pr-3 font-mono">{j.type}</td>
                  <td className="py-2 pr-3">
                    <span className={j.status === 'failed' ? 'text-danger' : j.status === 'done' ? 'text-muted' : 'text-accent'}>
                      {STATUS_LABEL[j.status] || j.status}
                    </span>
                  </td>
                  <td className="py-2 pr-3">{j.attempts}</td>
                  <td className="py-2 pr-3 text-muted">{formatDate(j.createdAt)}</td>
                  <td className="py-2 pr-3 text-danger">{j.lastError || '—'}</td>
                  <td className="py-2">
                    <button className="text-[11px] text-muted underline" onClick={() => remove(j.id)}>删除</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

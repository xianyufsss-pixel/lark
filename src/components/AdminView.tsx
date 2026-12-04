'use client';

import { useEffect, useState } from 'react';
import { cn, formatBytes, formatDate } from '@/lib/utils';
import { toast } from '@/lib/toast';
import { UsersPanel } from './admin/UsersPanel';
import { GroupsPanel } from './admin/GroupsPanel';
import { StoragesPanel } from './admin/StoragesPanel';
import { SettingsPanel } from './admin/SettingsPanel';
import { LogsPanel } from './admin/LogsPanel';
import { AdminImagesPanel } from './admin/AdminImagesPanel';
import { ReportsPanel } from './admin/ReportsPanel';

type Stats = {
  totals: {
    images: number;
    bytes: number;
    trash: number;
    users: number;
    albums: number;
    shares: number;
    active_shares: number;
    today_uploads: number;
    guest_images: number;
  };
  trend: { day: string; count: number; bytes: number }[];
  storages: { id: number; name: string; driver: string; count: number; bytes: number }[];
  top_users: { id: number; name: string; email: string; count: number; bytes: number }[];
  logs: { id: number; action: string; target: string; user_name: string; created_at: number }[];
};

const TABS = [
  { key: 'overview', label: '概览' },
  { key: 'images', label: '图片' },
  { key: 'users', label: '用户' },
  { key: 'groups', label: '角色组' },
  { key: 'storages', label: '存储' },
  { key: 'reports', label: '举报' },
  { key: 'logs', label: '日志' },
  { key: 'settings', label: '系统设置' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

const ACTION_LABELS: Record<string, string> = {
  upload: '上传图片',
  'admin.user.update': '修改用户',
  'admin.user.delete': '删除用户',
};

export function AdminView({ currentUserId }: { currentUserId: number }) {
  const [tab, setTab] = useState<TabKey>('overview');

  return (
    <div className="mx-auto max-w-[1060px] px-5 py-6 lg:px-10 lg:py-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">管理后台</h1>
          <p className="mt-1 text-[13px] text-muted">用户、角色组、存储、水印与站点设置。</p>
        </div>
      </div>

      <div className="mt-6 flex gap-1 overflow-x-auto border-b border-line pb-px">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'relative shrink-0 px-3.5 py-2 text-[12.5px] font-medium transition',
              tab === t.key ? 'text-ink' : 'text-muted hover:text-ink-soft',
            )}
          >
            {t.label}
            {tab === t.key && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ink" />}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'overview' && <Overview />}
        {tab === 'images' && <AdminImagesPanel />}
        {tab === 'users' && <UsersPanel currentUserId={currentUserId} />}
        {tab === 'groups' && <GroupsPanel />}
        {tab === 'storages' && <StoragesPanel />}
        {tab === 'reports' && <ReportsPanel />}
        {tab === 'logs' && <LogsPanel />}
        {tab === 'settings' && <SettingsPanel />}
      </div>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="mt-1.5 text-[22px] font-semibold tracking-tight tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-[10.5px] text-muted">{sub}</div>}
    </div>
  );
}

function Overview() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/v2/admin/stats', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setStats(json.data);
      else toast(json.message || '加载统计失败', 'error');
    })();
  }, []);

  if (!stats) {
    return (
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-[92px] rounded-2xl" />
          ))}
        </div>
        <div className="skeleton h-[240px] rounded-2xl" />
      </div>
    );
  }

  const maxTrend = Math.max(1, ...stats.trend.map((t) => t.count));
  const totalStorageBytes = Math.max(1, stats.storages.reduce((sum, s) => sum + s.bytes, 0));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="图片总数"
          value={String(stats.totals.images)}
          sub={`回收站 ${stats.totals.trash} 张`}
        />
        <StatCard label="存储用量" value={formatBytes(stats.totals.bytes)} sub={`${stats.totals.albums} 个相册`} />
        <StatCard
          label="用户"
          value={String(stats.totals.users)}
          sub={`今日上传 ${stats.totals.today_uploads} 张 · 游客图 ${stats.totals.guest_images} 张`}
        />
        <StatCard
          label="分享链接"
          value={String(stats.totals.shares)}
          sub={`生效中 ${stats.totals.active_shares} 条`}
        />
      </div>

      <section className="card p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[13.5px] font-medium">近 7 天上传</h2>
          <span className="text-[10.5px] text-muted">按天统计</span>
        </div>
        {stats.trend.length === 0 ? (
          <p className="py-10 text-center text-[12px] text-muted">最近 7 天还没有上传记录。</p>
        ) : (
          <div className="mt-5 flex h-[150px] items-end gap-3">
            {stats.trend.map((t) => (
              <div key={t.day} className="flex h-full w-12 shrink-0 flex-col items-center justify-end gap-1.5">
                <span className="text-[10px] tabular-nums text-muted opacity-0 transition group-hover:opacity-100">
                  {t.count}
                </span>
                <div
                  className="w-full rounded-t-md bg-gradient-to-t from-[#5b54ff] to-[#9b96ff] transition-all hover:brightness-105"
                  style={{ height: `${Math.max(10, Math.round((t.count / maxTrend) * 110))}px` }}
                  title={`${t.day}：${t.count} 张 / ${formatBytes(t.bytes)}`}
                />
                <span className="text-[9.5px] text-muted">{t.day.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="text-[13.5px] font-medium">存储分布</h2>
          <div className="mt-4 space-y-3">
            {stats.storages.map((s) => (
              <div key={s.id}>
                <div className="flex items-baseline justify-between text-[11.5px]">
                  <span className="truncate font-medium">
                    {s.name}
                    <span className="ml-1.5 text-[10px] font-normal text-muted">{s.driver}</span>
                  </span>
                  <span className="shrink-0 text-muted">
                    {s.count} 张 · {formatBytes(s.bytes)}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#eeece6]">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${Math.max(1, (s.bytes / totalStorageBytes) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
            {stats.storages.length === 0 && <p className="text-[12px] text-muted">暂无存储。</p>}
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-[13.5px] font-medium">用量最高的用户</h2>
          <div className="mt-3 divide-y divide-line-soft">
            {stats.top_users.map((u, i) => (
              <div key={u.id} className="flex items-center gap-3 py-2.5">
                <span className="w-4 text-[10.5px] tabular-nums text-muted">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium">{u.name}</div>
                  <div className="truncate text-[10.5px] text-muted">{u.email}</div>
                </div>
                <div className="shrink-0 text-right text-[11px] tabular-nums text-ink-soft">
                  {formatBytes(u.bytes)}
                  <div className="text-[10px] text-muted">{u.count} 张</div>
                </div>
              </div>
            ))}
            {stats.top_users.length === 0 && <p className="py-6 text-[12px] text-muted">暂无数据。</p>}
          </div>
        </section>
      </div>

      <section className="card overflow-hidden">
        <div className="border-b border-line-soft px-5 py-4">
          <h2 className="text-[13.5px] font-medium">最近操作</h2>
          <p className="mt-0.5 text-[10.5px] text-muted">审计日志，保留最近 40 条</p>
        </div>
        <div className="divide-y divide-line-soft">
          {stats.logs.map((log) => (
            <div key={log.id} className="flex items-center gap-3 px-5 py-2.5 text-[11.5px]">
              <span className="rounded bg-[#f3f1ec] px-1.5 py-0.5 text-[10px] text-ink-soft">
                {ACTION_LABELS[log.action] || log.action}
              </span>
              <span className="min-w-0 flex-1 truncate text-muted">
                {log.user_name} · {log.target || '—'}
              </span>
              <span className="shrink-0 text-[10.5px] text-muted">{formatDate(log.created_at)}</span>
            </div>
          ))}
          {stats.logs.length === 0 && <p className="px-5 py-8 text-center text-[12px] text-muted">暂无记录。</p>}
        </div>
      </section>
    </div>
  );
}

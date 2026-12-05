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
import { ModerationPanel } from './admin/ModerationPanel';
import { SecurityPanel } from './admin/SecurityPanel';
import { BillingPanel } from './admin/BillingPanel';
import { SupportPanel } from './admin/SupportPanel';
import { WebhookPanel } from './admin/WebhookPanel';
import { QueuePanel } from './admin/QueuePanel';

type HealthEntry = { id: number; name: string; driver: string; ok: boolean; latency: number; message: string };

type QuotaAlert = { id: number; name: string; used: number; max: number; percent: number };

type Stats = {
  health: { checkedAt: number; entries: HealthEntry[] } | null;
  quota_alerts?: QuotaAlert[];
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
    pending_review: number;
    views: number;
    saved_bytes: number;
  };
  days: number;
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
  { key: 'moderations', label: '违规记录' },
  { key: 'logs', label: '日志' },
  { key: 'security', label: '安全' },
  { key: 'billing', label: '商业化' },
  { key: 'support', label: '工单内容' },
  { key: 'webhooks', label: 'Webhook' },
  { key: 'queue', label: '任务队列' },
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
  const [pending, setPending] = useState(0);

  useEffect(() => {
    void fetch('/api/v2/admin/images/review', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => j?.status === 'success' && setPending(j.data.pending))
      .catch(() => undefined);
  }, [tab]);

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
            {t.key === 'images' && pending > 0 && (
              <span className="ml-1 inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[#c0442f] px-1 text-[9.5px] font-medium leading-none text-white">
                {pending > 99 ? '99+' : pending}
              </span>
            )}
            {tab === t.key && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ink" />}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'overview' && <Overview onGoto={(k) => setTab(k)} />}
        {tab === 'images' && <AdminImagesPanel />}
        {tab === 'users' && <UsersPanel currentUserId={currentUserId} />}
        {tab === 'groups' && <GroupsPanel />}
        {tab === 'storages' && <StoragesPanel />}
        {tab === 'reports' && <ReportsPanel />}
        {tab === 'moderations' && <ModerationPanel />}
        {tab === 'logs' && <LogsPanel />}
        {tab === 'security' && <SecurityPanel />}
        {tab === 'billing' && <BillingPanel />}
        {tab === 'support' && <SupportPanel />}
        {tab === 'webhooks' && <WebhookPanel />}
        {tab === 'queue' && <QueuePanel />}
        {tab === 'settings' && <SettingsPanel />}
      </div>
    </div>
  );
}

/** 30 天上传趋势：纯 SVG 折线 + 面积，鼠标悬停显示当天数据 */
function TrendPanel({
  stats,
  days,
  onDays,
}: {
  stats: Stats;
  days: number;
  onDays: (n: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [metric, setMetric] = useState<'count' | 'bytes'>('count');

  const points = stats.trend;
  const values = points.map((p) => (metric === 'count' ? p.count : p.bytes));
  const max = Math.max(1, ...values);

  const W = 1000;
  const H = 180;
  const pad = 6;
  const step = points.length > 1 ? (W - pad * 2) / (points.length - 1) : 0;
  const xy = (i: number) => [pad + i * step, H - pad - (values[i] / max) * (H - pad * 2)] as const;

  const line = points.map((_, i) => xy(i).join(',')).join(' ');
  const area = `${pad},${H} ${line} ${pad + (points.length - 1) * step},${H}`;

  const fmt = (v: number) => (metric === 'count' ? `${v} 张` : formatBytes(v));
  const active = hover === null ? points.length - 1 : hover;

  const totalBytes = Math.max(1, stats.storages.reduce((sum, s) => sum + s.bytes, 0));
  const COLORS = ['#5b54ff', '#3f9c74', '#d9883d', '#4a86c8', '#b7597f', '#8a8a8a'];

  let offset = 0;
  const arcs = stats.storages.map((s, i) => {
    const frac = s.bytes / totalBytes;
    const arc = { ...s, frac, color: COLORS[i % COLORS.length], dash: frac * 100, offset };
    offset += frac * 100;
    return arc;
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[13.5px] font-medium">上传趋势</h2>
            <p className="mt-0.5 text-[10.5px] text-muted">
              {points[active]?.day} · {fmt(values[active] ?? 0)}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex rounded-lg bg-[#f3f1ec] p-0.5">
              {(['count', 'bytes'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMetric(m)}
                  className={`rounded-md px-2 py-1 text-[10.5px] transition ${
                    metric === m ? 'bg-white text-ink shadow-sm' : 'text-muted'
                  }`}
                >
                  {m === 'count' ? '张数' : '容量'}
                </button>
              ))}
            </div>
            <div className="flex rounded-lg bg-[#f3f1ec] p-0.5">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  onClick={() => onDays(d)}
                  className={`rounded-md px-2 py-1 text-[10.5px] transition ${
                    days === d ? 'bg-white text-ink shadow-sm' : 'text-muted'
                  }`}
                >
                  {d}天
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="relative mt-3">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[168px] w-full">
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#5b54ff" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#5b54ff" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((r) => (
              <line
                key={r}
                x1={0}
                x2={W}
                y1={H * r}
                y2={H * r}
                stroke="#eceae4"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <polygon points={area} fill="url(#trendFill)" />
            <polyline
              points={line}
              fill="none"
              stroke="#5b54ff"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={xy(active)[0]}
              x2={xy(active)[0]}
              y1={0}
              y2={H}
              stroke="#5b54ff"
              strokeOpacity={0.18}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            {points.map((_, i) => (
              <rect
                key={i}
                x={xy(i)[0] - step / 2}
                y={0}
                width={Math.max(step, 1)}
                height={H}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            ))}
          </svg>
          <div
            className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-2 ring-[#5b54ff]"
            style={{
              left: `${(xy(active)[0] / W) * 100}%`,
              top: `${(xy(active)[1] / H) * 100}%`,
            }}
          />
        </div>
        <div className="mt-1.5 flex justify-between text-[9.5px] tabular-nums text-muted">
          <span>{points[0]?.day.slice(5)}</span>
          <span>{points[Math.floor(points.length / 2)]?.day.slice(5)}</span>
          <span>{points[points.length - 1]?.day.slice(5)}</span>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[13.5px] font-medium">存储分布</h2>
        <div className="mt-4 flex items-center gap-5">
          <svg viewBox="0 0 120 120" className="h-[112px] w-[112px] shrink-0 -rotate-90">
            <circle cx="60" cy="60" r="46" fill="none" stroke="#f1efe9" strokeWidth="14" />
            {arcs.map((a) => (
              <circle
                key={a.id}
                cx="60"
                cy="60"
                r="46"
                fill="none"
                stroke={a.color}
                strokeWidth="14"
                strokeDasharray={`${a.dash} ${100 - a.dash}`}
                strokeDashoffset={-a.offset}
                strokeLinecap="butt"
                pathLength={100}
              />
            ))}
          </svg>
          <div className="min-w-0 flex-1 space-y-2">
            {arcs.length === 0 && <p className="text-[11.5px] text-muted">暂无存储。</p>}
            {arcs.map((a) => (
              <div key={a.id} className="flex items-center gap-2 text-[11px]">
                <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: a.color }} />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                <span className="shrink-0 tabular-nums text-muted">{Math.round(a.frac * 100)}%</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line-soft pt-3 text-[11px]">
          <div>
            <div className="text-muted">总访问</div>
            <div className="mt-0.5 font-medium tabular-nums">{stats.totals.views.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-muted">优化省下</div>
            <div className="mt-0.5 font-medium tabular-nums">{formatBytes(stats.totals.saved_bytes)}</div>
          </div>
        </div>
      </section>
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

function Overview({ onGoto }: { onGoto: (tab: TabKey) => void }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [days, setDays] = useState(30);

  useEffect(() => {
    void (async () => {
      const res = await fetch(`/api/v2/admin/stats?days=${days}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setStats(json.data);
      else toast(json.message || '加载统计失败', 'error');
    })();
  }, [days]);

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

      {stats.quota_alerts && stats.quota_alerts.length > 0 && (
        <div className="rounded-xl border border-[#f2ddb0] bg-[#fdf8ee] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-medium text-[#9a6b1f]">容量预警</span>
            <span className="text-[11px] text-[#a98a55]">
              {stats.quota_alerts.length} 个用户存储用量超过 80%，建议扩容或清理
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {stats.quota_alerts.map((u) => (
              <span
                key={u.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-1 text-[11px] text-ink"
                title={`${formatBytes(u.used)} / ${formatBytes(u.max)}`}
              >
                {u.name}
                <span className="text-muted">{u.percent}%</span>
                <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[#eee6d5]">
                  <span
                    className="block h-full rounded-full bg-[#d9a23a]"
                    style={{ width: `${Math.min(100, u.percent)}%` }}
                  />
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {stats.health && stats.health.entries.some((e) => !e.ok) && (
        <div className="rounded-xl border border-[#f0c9c9] bg-[#fdf2f2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-medium text-[#a33]">存储异常</span>
            <span className="text-[11px] text-[#a86a6a]">
              {stats.health.entries.filter((e) => !e.ok).length} 个存储连接失败，上传会受影响
            </span>
            <button
              onClick={async () => {
                const res = await fetch('/api/v2/admin/storages/health', { method: 'POST' });
                const json = await res.json();
                if (json.status === 'success') {
                  toast('巡检完成');
                  setStats({ ...stats, health: json.data });
                } else toast(json.message || '巡检失败', 'error');
              }}
              className="ml-auto rounded-md border border-[#e3b8b8] px-2.5 py-1 text-[11px] text-[#a33]"
            >
              重新巡检
            </button>
          </div>
          <ul className="mt-2 space-y-1">
            {stats.health.entries
              .filter((e) => !e.ok)
              .map((e) => (
                <li key={e.id} className="text-[11px] text-[#8a5c5c]">
                  <span className="font-medium">{e.name}</span>（{e.driver}）：{e.message}
                </li>
              ))}
          </ul>
        </div>
      )}

      {stats.totals.pending_review > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-[#f0dfc0] bg-[#fdf7ec] px-4 py-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f3e3c4] text-[12px] text-[#96631a]">
            !
          </span>
          <p className="min-w-0 flex-1 text-[12px] text-[#8a6323]">
            有 <strong className="font-semibold">{stats.totals.pending_review}</strong> 张图片等待审核，审核通过后才会出现在广场与公开页。
          </p>
          <button
            onClick={() => onGoto('images')}
            className="shrink-0 text-[11.5px] font-medium text-[#8a6323] underline"
          >
            去审核
          </button>
        </div>
      )}

      <TrendPanel stats={stats} days={days} onDays={setDays} />

      <div className="grid gap-4">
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

'use client';

import { useEffect, useState } from 'react';
import { useWorkspace } from '@/components/Workspace';
import { toast } from '@/lib/toast';
import { formatBytes, formatDate, cn } from '@/lib/utils';
import { SharesPanel } from '@/components/SharesPanel';
import { AlbumsPanel } from '@/components/AlbumsPanel';
import { TwoFactorPanel } from '@/components/TwoFactorPanel';
import { SubscriptionPanel } from '@/components/SubscriptionPanel';
import { ThemeToggle } from '@/components/ThemeToggle';

type Tab = 'account' | 'tokens' | 'albums' | 'shares' | 'storages';

type TokenRow = {
  id: number;
  name: string;
  prefix: string;
  last_used_at: number | null;
  expires_at: number | null;
  created_at: number;
};

type StorageRow = {
  id: number;
  name: string;
  driver: string;
  config: Record<string, unknown>;
  public_url: string;
  path_template: string;
  is_default: boolean;
};

export function SettingsView({ isAdmin }: { isAdmin: boolean }) {
  const [tab, setTab] = useState<Tab>('account');

  const tabs: { key: Tab; label: string }[] = [
    { key: 'account', label: '账户' },
    { key: 'tokens', label: 'API 令牌' },
    { key: 'albums', label: '相册' },
    { key: 'shares', label: '分享链接' },
    ...(isAdmin ? [{ key: 'storages' as Tab, label: '存储策略' }] : []),
  ];

  return (
    <div className="mx-auto max-w-[880px] px-5 py-6 lg:px-10 lg:py-9">
      <h1 className="text-[24px] font-semibold tracking-tight">设置</h1>
      <p className="mt-1 text-[13px] text-muted">管理账号信息、接口令牌、分享链接与图片存储位置。</p>

      <div className="mt-7 flex gap-1 border-b border-line">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'relative px-3.5 py-2.5 text-[13px] font-medium transition',
              tab === t.key ? 'text-ink' : 'text-muted hover:text-ink-soft',
            )}
          >
            {t.label}
            {tab === t.key && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ink" />}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'account' && <AccountPanel />}
        {tab === 'tokens' && <TokenPanel />}
        {tab === 'albums' && <AlbumsPanel />}
        {tab === 'shares' && <SharesPanel />}
        {tab === 'storages' && <StoragePanel isAdmin={isAdmin} />}
      </div>
    </div>
  );
}

/* ----------------------------- 账户 ----------------------------- */

function AccountPanel() {
  const { profile, refreshProfile } = useWorkspace();
  const [name, setName] = useState(profile?.name ?? '');
  const [avatar, setAvatar] = useState(profile?.avatar ?? '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const [emailNew, setEmailNew] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setAvatar(profile.avatar ?? '');
    }
  }, [profile]);

  const percent =
    profile && profile.capacity_max > 0
      ? Math.min(100, (profile.capacity_used / profile.capacity_max) * 100)
      : 0;

  async function saveProfile() {
    setSaving(true);
    try {
      const res = await fetch('/api/v2/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, avatar }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '保存失败', 'error');
      toast('资料已更新');
      await refreshProfile();
    } finally {
      setSaving(false);
    }
  }

  async function sendEmailCode() {
    if (!emailNew) return toast('请先填写新邮箱', 'error');
    setSendingCode(true);
    try {
      const res = await fetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailNew, purpose: 'change' }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '发送失败', 'error');
      toast('验证码已发送');
      setCooldown(60);
      const timer = setInterval(() => {
        setCooldown((c) => {
          if (c <= 1) {
            clearInterval(timer);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    } finally {
      setSendingCode(false);
    }
  }

  async function changeEmail() {
    setSaving(true);
    try {
      const res = await fetch('/api/v2/profile/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailNew, code: emailCode }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '更换失败', 'error');
      toast('邮箱已更换');
      setShowEmail(false);
      setEmailNew('');
      setEmailCode('');
      await refreshProfile();
    } finally {
      setSaving(false);
    }
  }

  async function savePassword() {
    if (newPassword.length < 8) return toast('新密码至少 8 位', 'error');
    setSaving(true);
    try {
      const res = await fetch('/api/v2/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '修改失败', 'error');
      toast('密码已更新');
      setOldPassword('');
      setNewPassword('');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <div className="flex items-center gap-4">
          {profile?.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.avatar}
              alt=""
              className="h-14 w-14 rounded-full object-cover ring-1 ring-line"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-ink text-[18px] font-semibold text-white">
              {profile?.name?.slice(0, 1).toUpperCase() ?? 'U'}
            </div>
          )}
          <div>
            <div className="text-[15px] font-medium">{profile?.name}</div>
            <div className="mt-0.5 text-[12px] text-muted">
              {profile?.email} · {profile?.role_group?.name ?? '默认角色组'}
              {profile?.is_admin && (
                <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                  管理员
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11.5px] font-medium text-muted">昵称</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="input h-10" />
          </div>
          <div>
            <label className="mb-1.5 block text-[11.5px] font-medium text-muted">头像地址（可选）</label>
            <input
              value={avatar}
              onChange={(e) => setAvatar(e.target.value)}
              className="input h-10"
              placeholder="https://… 或 /i/…"
            />
          </div>
        </div>

        <button onClick={saveProfile} disabled={saving} className="btn-primary mt-4 h-9 px-4 text-[12.5px]">
          保存资料
        </button>
      </section>

      <section className="card p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[14px] font-medium">登录邮箱</h2>
          <span className="text-[12px] text-muted">{profile?.email}</span>
        </div>

        {!showEmail ? (
          <button
            onClick={() => setShowEmail(true)}
            className="btn-outline mt-4 h-9 px-4 text-[12.5px]"
          >
            更换邮箱
          </button>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <input
                value={emailNew}
                onChange={(e) => setEmailNew(e.target.value)}
                className="input h-10"
                placeholder="新邮箱"
                type="email"
              />
              <button
                onClick={() => void sendEmailCode()}
                disabled={sendingCode || cooldown > 0}
                className="btn-outline h-10 shrink-0 px-3 text-[12px] disabled:opacity-50"
              >
                {cooldown > 0 ? `${cooldown}s 后重发` : sendingCode ? '发送中' : '发送验证码'}
              </button>
            </div>
            <input
              value={emailCode}
              onChange={(e) => setEmailCode(e.target.value)}
              className="input h-10"
              placeholder="6 位验证码"
              inputMode="numeric"
              maxLength={6}
            />
            <div className="flex gap-2">
              <button
                onClick={() => void changeEmail()}
                disabled={saving || !emailNew || !emailCode}
                className="btn-primary h-9 px-4 text-[12.5px]"
              >
                确认更换
              </button>
              <button
                onClick={() => {
                  setShowEmail(false);
                  setEmailNew('');
                  setEmailCode('');
                }}
                className="btn-ghost h-9 px-3 text-[12.5px]"
              >
                取消
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[14px] font-medium">存储用量</h2>
          <span className="text-[12px] tabular-nums text-muted">
            {formatBytes(profile?.capacity_used ?? 0)} /{' '}
            {profile?.capacity_max ? formatBytes(profile.capacity_max) : '不限'}
          </span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#efede7]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#5b54ff] to-[#918cff]"
            style={{ width: `${profile?.capacity_max ? Math.max(2, percent) : 4}%` }}
          />
        </div>
        <div className="mt-2.5 flex gap-5 text-[11.5px] text-muted">
          <span>图片 {profile?.image_count ?? 0} 张</span>
          <span>单文件上限 {profile?.max_file_size ? formatBytes(profile.max_file_size) : '不限'}</span>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">修改密码</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11.5px] font-medium text-muted">当前密码</label>
            <input
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              className="input h-10"
              placeholder="••••••••"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[11.5px] font-medium text-muted">新密码</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input h-10"
              placeholder="至少 8 位"
            />
          </div>
        </div>
        <button
          onClick={savePassword}
          disabled={saving || !oldPassword || !newPassword}
          className="btn-outline mt-4 h-9 px-4 text-[12.5px]"
        >
          更新密码
        </button>
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">外观主题</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          选择浅色、深色或跟随系统。设置会保存在本机，对所有页面生效。
        </p>
        <div className="mt-4">
          <ThemeToggle />
        </div>
      </section>

      <SubscriptionPanel />
      <TwoFactorPanel />
    </div>
  );
}

/* ----------------------------- 令牌 ----------------------------- */

function TokenPanel() {
  const [rows, setRows] = useState<TokenRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [days, setDays] = useState('0');
  const [issued, setIssued] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/v2/tokens', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setRows(json.data.data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function create() {
    const res = await fetch('/api/v2/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name || '默认令牌', expires_in_days: Number(days) || 0 }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '创建失败', 'error');
    setIssued(json.data.token);
    setName('');
    setDays('0');
    setCreating(false);
    await load();
  }

  async function revoke(id: number) {
    if (!window.confirm('吊销后使用该令牌的客户端将立即失效，确定？')) return;
    const res = await fetch(`/api/v2/tokens/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status === 'success') {
      toast('令牌已吊销');
      await load();
    } else {
      toast(json.message || '操作失败', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
          <div>
            <h2 className="text-[14px] font-medium">API 令牌</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">
              用于接口上传，请求头携带 <code className="rounded bg-[#f2f0ea] px-1 py-0.5 font-mono text-[10.5px]">Authorization: Bearer &lt;令牌&gt;</code>
            </p>
          </div>
          <button onClick={() => setCreating(true)} className="btn-primary h-8 px-3 text-[12px]">
            新建令牌
          </button>
        </div>

        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1].map((i) => (
              <div key={i} className="skeleton h-12 rounded-lg" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center text-[12.5px] text-muted">
            还没有令牌。创建后可用于 PicGo、Typora 或自己的脚本。
          </div>
        ) : (
          <div className="divide-y divide-line-soft">
            {rows.map((t) => (
              <div key={t.id} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <div className="flex items-center gap-2 text-[12.5px] font-medium">
                    {t.name}
                    <span className="rounded bg-[#f2f0ea] px-1.5 py-0.5 font-mono text-[10px] text-muted">
                      {t.prefix}••••••
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-muted">
                    创建于 {formatDate(t.created_at)} ·{' '}
                    {t.expires_at ? `到期 ${formatDate(t.expires_at)}` : '永久有效'} ·{' '}
                    {t.last_used_at ? `最近使用 ${formatDate(t.last_used_at)}` : '尚未使用'}
                  </div>
                </div>
                <button
                  onClick={() => void revoke(t.id)}
                  className="rounded-lg px-2.5 py-1.5 text-[11.5px] text-danger transition hover:bg-danger-soft"
                >
                  吊销
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card p-5">
        <h2 className="text-[13px] font-medium">命令行示例</h2>
        <pre className="mt-2.5 overflow-x-auto rounded-xl bg-[#141418] px-4 py-3.5 text-[11.5px] leading-relaxed text-[#d8d8e0]">
{`curl -X POST ${typeof window !== 'undefined' ? window.location.origin : 'https://your-domain'}/api/v2/upload \\
  -H "Authorization: Bearer 1|xxxxxxxx" \\
  -F "file=@photo.jpg"`}
        </pre>
      </section>

      {creating && (
        <Modal title="新建 API 令牌" onClose={() => setCreating(false)}>
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">名称</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：PicGo" className="input h-10" />
            </div>
            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">有效期</label>
              <select value={days} onChange={(e) => setDays(e.target.value)} className="input h-10">
                <option value="0">永久有效</option>
                <option value="30">30 天</option>
                <option value="90">90 天</option>
                <option value="365">1 年</option>
              </select>
            </div>
            <button onClick={() => void create()} className="btn-primary h-10 w-full">
              创建
            </button>
          </div>
        </Modal>
      )}

      {issued && (
        <Modal title="令牌已创建" onClose={() => setIssued(null)}>
          <p className="text-[12.5px] leading-relaxed text-ink-soft">
            请立即复制保存。出于安全考虑，<strong>关闭后无法再次查看</strong>。
          </p>
          <div className="mt-3 flex gap-2">
            <code className="min-w-0 flex-1 truncate rounded-xl border border-line bg-[#faf9f5] px-3 py-2.5 font-mono text-[11.5px]">
              {issued}
            </code>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(issued);
                toast('令牌已复制');
              }}
              className="btn-primary shrink-0 px-3.5"
            >
              复制
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ----------------------------- 存储 ----------------------------- */

function StoragePanel({ isAdmin }: { isAdmin: boolean }) {
  const [rows, setRows] = useState<StorageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/v2/storages', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setRows(json.data.data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function remove(id: number) {
    if (!window.confirm('确定移除这个存储策略？')) return;
    const res = await fetch(`/api/v2/storages?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status === 'success') {
      toast('存储已移除');
      await load();
    } else {
      toast(json.message || '移除失败', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
          <div>
            <h2 className="text-[14px] font-medium">存储策略</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">
              图片实际存放的位置。可以同时接入本地磁盘与 S3 兼容对象存储。
            </p>
          </div>
          {isAdmin && (
            <button onClick={() => setAdding(true)} className="btn-primary h-8 px-3 text-[12px]">
              添加存储
            </button>
          )}
        </div>

        {loading ? (
          <div className="space-y-2 p-5">
            <div className="skeleton h-14 rounded-lg" />
            <div className="skeleton h-14 rounded-lg" />
          </div>
        ) : (
          <div className="divide-y divide-line-soft">
            {rows.map((s) => (
              <div key={s.id} className="flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f2f0ea] text-[11px] font-semibold uppercase text-ink-soft">
                    {s.driver === 'local' ? '本地' : 'S3'}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-[12.5px] font-medium">
                      {s.name}
                      {s.is_default && (
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                          默认
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-muted">
                      {s.driver === 'local' ? s.path_template : `${String(s.config.bucket ?? '')} · ${s.config.region ?? 'auto'}`}
                      {s.public_url && ` · ${s.public_url}`}
                    </div>
                  </div>
                </div>
                {isAdmin && s.driver !== 'local' && (
                  <button
                    onClick={() => void remove(s.id)}
                    className="rounded-lg px-2.5 py-1.5 text-[11.5px] text-danger transition hover:bg-danger-soft"
                  >
                    移除
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {!isAdmin && (
        <p className="text-[11.5px] text-muted">存储策略由管理员统一配置。</p>
      )}

      {adding && <AddStorageModal onClose={() => setAdding(false)} onDone={load} />}
    </div>
  );
}

function AddStorageModal({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const [driver, setDriver] = useState<'local' | 's3'>('s3');
  const [form, setForm] = useState({
    name: '',
    endpoint: '',
    region: 'auto',
    bucket: '',
    accessKeyId: '',
    secretAccessKey: '',
    public_url: '',
    is_default: false,
  });
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    if (!form.name.trim()) return toast('请填写存储名称', 'error');
    setBusy(true);
    try {
      const res = await fetch('/api/v2/storages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          driver,
          is_default: form.is_default,
          public_url: form.public_url,
          config:
            driver === 's3'
              ? {
                  endpoint: form.endpoint,
                  region: form.region,
                  bucket: form.bucket,
                  accessKeyId: form.accessKeyId,
                  secretAccessKey: form.secretAccessKey,
                  cdnUrl: form.public_url,
                }
              : {},
        }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '创建失败', 'error');
      toast('存储已添加');
      await onDone();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="添加存储" onClose={onClose} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#f0eee9] p-1">
          {(['s3', 'local'] as const).map((d) => (
            <button
              key={d}
              onClick={() => setDriver(d)}
              className={cn(
                'rounded-lg py-2 text-[12.5px] font-medium transition',
                driver === d ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink',
              )}
            >
              {d === 's3' ? 'S3 兼容存储' : '服务器本地'}
            </button>
          ))}
        </div>

        <Field label="名称">
          <input value={form.name} onChange={(e) => set('name', e.target.value)} className="input h-10" placeholder="例如：阿里云 OSS" />
        </Field>

        {driver === 's3' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Endpoint">
                <input value={form.endpoint} onChange={(e) => set('endpoint', e.target.value)} className="input h-10" placeholder="https://oss-cn-hangzhou.aliyuncs.com" />
              </Field>
              <Field label="Region">
                <input value={form.region} onChange={(e) => set('region', e.target.value)} className="input h-10" placeholder="auto" />
              </Field>
            </div>
            <Field label="Bucket">
              <input value={form.bucket} onChange={(e) => set('bucket', e.target.value)} className="input h-10" placeholder="my-bucket" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Access Key ID">
                <input value={form.accessKeyId} onChange={(e) => set('accessKeyId', e.target.value)} className="input h-10 font-mono text-[12px]" />
              </Field>
              <Field label="Access Key Secret">
                <input
                  type="password"
                  value={form.secretAccessKey}
                  onChange={(e) => set('secretAccessKey', e.target.value)}
                  className="input h-10 font-mono text-[12px]"
                />
              </Field>
            </div>
          </>
        )}

        <Field label="公开访问域名（可选）">
          <input value={form.public_url} onChange={(e) => set('public_url', e.target.value)} className="input h-10" placeholder="https://img.example.com" />
        </Field>

        <label className="flex items-center gap-2 text-[12.5px] text-ink-soft">
          <input type="checkbox" checked={form.is_default} onChange={(e) => set('is_default', e.target.checked)} className="h-3.5 w-3.5 accent-[#4b46e0]" />
          设为默认存储
        </label>

        <button onClick={() => void submit()} disabled={busy} className="btn-primary h-10 w-full">
          {busy ? '保存中…' : '保存存储'}
        </button>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-[11.5px] font-medium text-muted">{label}</label>
      {children}
    </div>
  );
}

export function Modal({
  title,
  children,
  onClose,
  wide,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <button className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] animate-fade" onClick={onClose} aria-label="关闭" />
      <div
        className={cn(
          'relative w-full animate-scale-in rounded-2xl border border-line bg-surface p-5 shadow-[0_30px_80px_-20px_rgba(20,20,30,0.4)]',
          wide ? 'max-w-[520px]' : 'max-w-[420px]',
        )}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-medium">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-black/5 hover:text-ink">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

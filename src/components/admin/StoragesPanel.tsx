'use client';

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { Field, Modal, Section, Toggle, EmptyHint } from './ui';

type StorageRow = {
  id: number;
  name: string;
  driver: 'local' | 's3' | 'ftp' | 'sftp' | 'webdav' | 'qiniu' | 'upyun';
  public_url: string;
  path_template: string;
  is_default: boolean;
  enabled: boolean;
  image_count: number;
  role_group_ids: number[];
  config: Record<string, unknown>;
};

type GroupBrief = { id: number; name: string };

type Form = {
  id: number;
  name: string;
  driver: 'local' | 's3' | 'ftp' | 'sftp' | 'webdav' | 'qiniu' | 'upyun';
  host: string;
  port: string;
  username: string;
  password: string;
  privateKey: string;
  basePath: string;
  davUrl: string;
  ftpSecure: boolean;
  endpoint: string;
  region: string;
  bucket: string;
  access_key_id: string;
  secret_access_key: string;
  force_path_style: boolean;
  cdn_url: string;
  public_url: string;
  path_template: string;
  enabled: boolean;
  is_default: boolean;
  role_group_ids: number[];
};

const BLANK: Form = {
  id: 0,
  name: '',
  driver: 'local',
  host: '',
  port: '',
  username: '',
  password: '',
  privateKey: '',
  basePath: '',
  davUrl: '',
  ftpSecure: false,
  endpoint: '',
  region: '',
  bucket: '',
  access_key_id: '',
  secret_access_key: '',
  force_path_style: true,
  cdn_url: '',
  public_url: '',
  path_template: '{Y}/{m}/{d}/{hash}.{ext}',
  enabled: true,
  is_default: false,
  role_group_ids: [],
};

const PRESETS: { label: string; endpoint: string; region: string }[] = [
  { label: '阿里云 OSS', endpoint: 'https://oss-cn-hangzhou.aliyuncs.com', region: 'oss-cn-hangzhou' },
  { label: '腾讯云 COS', endpoint: 'https://cos.ap-guangzhou.myqcloud.com', region: 'ap-guangzhou' },
  { label: '七牛 Kodo', endpoint: 'https://s3-cn-east-1.qiniucs.com', region: 'cn-east-1' },
  { label: '多吉云', endpoint: 'https://s3.cn-north-1.dogecdn.com', region: 'cn-north-1' },
  { label: 'Cloudflare R2', endpoint: 'https://<account>.r2.cloudflarestorage.com', region: 'auto' },
  { label: 'MinIO', endpoint: 'http://127.0.0.1:9000', region: 'us-east-1' },
];

function toForm(row: StorageRow): Form {
  return {
    id: row.id,
    name: row.name,
    driver: row.driver as Form['driver'],
    host: String(row.config.host ?? ''),
    port: String(row.config.port ?? ''),
    username: String(row.config.user ?? row.config.username ?? ''),
    password: '',
    privateKey: '',
    basePath: String(row.config.basePath ?? ''),
    davUrl: String(row.config.url ?? ''),
    ftpSecure: !!row.config.secure,
    endpoint: String(row.config.endpoint ?? ''),
    region: String(row.config.region ?? ''),
    bucket: String(row.config.bucket ?? ''),
    access_key_id: String(row.config.access_key_id ?? ''),
    secret_access_key: '',
    force_path_style: !!row.config.force_path_style,
    cdn_url: String(row.config.cdn_url ?? ''),
    public_url: row.public_url,
    path_template: row.path_template,
    enabled: row.enabled,
    is_default: row.is_default,
    role_group_ids: row.role_group_ids,
  };
}

export function StoragesPanel() {
  const [rows, setRows] = useState<StorageRow[]>([]);
  const [groups, setGroups] = useState<GroupBrief[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    const [sRes, gRes] = await Promise.all([
      fetch('/api/v2/admin/storages', { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/v2/admin/groups', { cache: 'no-store' }).then((r) => r.json()),
    ]);
    if (sRes.status === 'success') setRows(sRes.data);
    else toast(sRes.message || '加载失败', 'error');
    if (gRes.status === 'success') setGroups(gRes.data);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  const payload = () => {
    if (!form) return null;
    return {
      id: form.id || undefined,
      name: form.name,
      driver: form.driver,
      config:
        form.driver === 's3'
          ? {
              endpoint: form.endpoint,
              region: form.region,
              bucket: form.bucket,
              access_key_id: form.access_key_id,
              secret_access_key: form.secret_access_key,
              force_path_style: form.force_path_style,
              cdn_url: form.cdn_url,
            }
          : form.driver === 'ftp'
            ? {
                host: form.host,
                port: Number(form.port) || 21,
                user: form.username,
                password: form.password,
                secure: form.ftpSecure,
                basePath: form.basePath,
              }
            : form.driver === 'sftp'
              ? {
                  host: form.host,
                  port: Number(form.port) || 22,
                  user: form.username,
                  password: form.password,
                  privateKey: form.privateKey,
                  basePath: form.basePath,
                }
              : form.driver === 'webdav'
                ? {
                    url: form.davUrl,
                    username: form.username,
                    password: form.password,
                    basePath: form.basePath,
                  }
                : form.driver === 'qiniu'
                  ? {
                      bucket: form.bucket,
                      zone: form.region || 'z0',
                      access_key_id: form.access_key_id,
                      secret_access_key: form.secret_access_key,
                      basePath: form.basePath,
                    }
                  : form.driver === 'upyun'
                    ? {
                        bucket: form.bucket,
                        username: form.username,
                        password: form.password,
                        basePath: form.basePath,
                      }
                    : {},
      public_url: form.public_url,
      path_template: form.path_template,
      enabled: form.enabled,
      is_default: form.is_default,
      role_group_ids: form.role_group_ids,
    };
  };

  async function save() {
    const body = payload();
    if (!body || !form) return;
    if (!form.name.trim()) return toast('请填写存储名称', 'error');
    if (form.driver === 's3' && (!form.endpoint || !form.bucket)) return toast('请填写 Endpoint 与 Bucket', 'error');
    if ((form.driver === 'ftp' || form.driver === 'sftp') && !form.host) return toast('请填写主机地址', 'error');
    if (form.driver === 'webdav' && !form.davUrl) return toast('请填写 WebDAV 地址', 'error');
    if ((form.driver === 'qiniu' || form.driver === 'upyun') && !form.bucket) return toast('请填写 Bucket', 'error');
    if (form.driver === 'qiniu' && (!form.access_key_id || !form.secret_access_key)) return toast('请填写七牛 AccessKey / SecretKey', 'error');
    if (form.driver === 'upyun' && (!form.username || !form.password)) return toast('请填写又拍云操作员账号与密码', 'error');
    if ((form.driver === 'ftp' || form.driver === 'sftp' || form.driver === 'webdav' || form.driver === 'qiniu' || form.driver === 'upyun') && !form.public_url) {
      return toast('这类存储没有默认公网地址，请填写「公开访问域名」', 'error');
    }

    setBusy(true);
    try {
      const res = await fetch('/api/v2/admin/storages', {
        method: form.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '保存失败', 'error');
      toast('已保存');
      setForm(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    const body = payload();
    if (!body) return;
    setTesting(true);
    try {
      const res = await fetch('/api/v2/admin/storages', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '连接失败', 'error');
      toast(`连接正常，往返 ${json.data.latency_ms} ms`);
    } finally {
      setTesting(false);
    }
  }

  async function remove(row: StorageRow) {
    if (!confirm(`删除存储「${row.name}」？`)) return;
    const res = await fetch(`/api/v2/admin/storages?id=${row.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '删除失败', 'error');
    toast('已删除');
    await load();
  }

  const set = (patch: Partial<Form>) => setForm((prev) => (prev ? { ...prev, ...patch } : prev));

  return (
    <div className="space-y-4">
      <Section
        title="存储策略"
        description="本地磁盘、S3 兼容对象存储（OSS / COS / R2 / MinIO / B2）、FTP / SFTP 以及 WebDAV 共用同一套读写接口。凭据使用 AES-256-GCM 加密后落库，页面上永不回显明文。"
        action={
          <button onClick={() => setForm({ ...BLANK })} className="btn-primary shrink-0">
            新建存储
          </button>
        }
      >
        {loading ? (
          <div className="space-y-2">
            <div className="skeleton h-16 rounded-xl" />
            <div className="skeleton h-16 rounded-xl" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyHint>还没有存储策略。</EmptyHint>
        ) : (
          <div className="space-y-2.5">
            {rows.map((row) => (
              <div key={row.id} className="rounded-xl border border-line-soft bg-[#fbfaf8] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium">{row.name}</span>
                      <span className="chip">
                        {row.driver === 's3'
                          ? 'S3 兼容'
                          : row.driver === 'qiniu'
                            ? '七牛云'
                            : row.driver === 'upyun'
                              ? '又拍云'
                              : row.driver === 'ftp'
                            ? 'FTP'
                            : row.driver === 'sftp'
                              ? 'SFTP'
                              : row.driver === 'webdav'
                                ? 'WebDAV'
                                : '本地'}
                      </span>
                      {row.is_default && (
                        <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9.5px] font-medium text-accent">
                          默认
                        </span>
                      )}
                      {!row.enabled && (
                        <span className="rounded bg-[#f3f1ec] px-1.5 py-0.5 text-[9.5px] text-muted">已停用</span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                      <span>{row.image_count} 张图片</span>
                      {row.driver === 's3' && <span>Bucket：{String(row.config.bucket || '—')}</span>}
                      {row.driver === 's3' && (
                        <span className="max-w-[280px] truncate">Endpoint：{String(row.config.endpoint ?? '')}</span>
                      )}
                      {(row.driver === 'ftp' || row.driver === 'sftp') && (
                        <span>
                          {row.driver.toUpperCase()}：{String(row.config.host ?? '')}:{String(row.config.port ?? '')}
                        </span>
                      )}
                      {row.driver === 'webdav' && (
                        <span className="max-w-[280px] truncate">WebDAV：{String(row.config.url ?? '')}</span>
                      )}
                      <span className="max-w-[280px] truncate">路径：{row.path_template}</span>
                      <span>
                        可用角色组：
                        {row.role_group_ids.length === 0
                          ? '全部'
                          : row.role_group_ids.map((id) => groups.find((g) => g.id === id)?.name || `#${id}`).join('、')}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button onClick={() => setForm(toForm(row))} className="btn-outline px-3 py-1.5 text-[11.5px]">
                      编辑
                    </button>
                    <button
                      onClick={() => void remove(row)}
                      className="btn-ghost px-2.5 py-1.5 text-[11.5px] text-danger hover:bg-danger/5"
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Modal
        open={!!form}
        title={form?.id ? '编辑存储' : '新建存储'}
        onClose={() => setForm(null)}
        onConfirm={save}
        busy={busy}
        wide
      >
        {form && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="名称">
                <input value={form.name} onChange={(e) => set({ name: e.target.value })} className="input" placeholder="例如：主站 R2" />
              </Field>
              <Field label="驱动">
                <select
                  value={form.driver}
                  onChange={(e) => set({ driver: e.target.value as Form['driver'] })}
                  className="input"
                >
                  <option value="local">本地磁盘</option>
                  <option value="s3">S3 兼容（OSS / COS / R2 / MinIO / B2）</option>
                  <option value="qiniu">七牛云（原生）</option>
                  <option value="upyun">又拍云（原生）</option>
                  <option value="ftp">FTP</option>
                  <option value="sftp">SFTP</option>
                  <option value="webdav">WebDAV</option>
                </select>
              </Field>
            </div>

            {(form.driver === 'ftp' || form.driver === 'sftp') && (
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="主机地址">
                  <input
                    value={form.host}
                    onChange={(e) => set({ host: e.target.value })}
                    className="input font-mono text-[12px]"
                    placeholder="ftp.example.com"
                  />
                </Field>
                <Field label="端口" hint={form.driver === 'ftp' ? '默认 21' : '默认 22'}>
                  <input
                    value={form.port}
                    onChange={(e) => set({ port: e.target.value })}
                    className="input"
                    placeholder={form.driver === 'ftp' ? '21' : '22'}
                  />
                </Field>
                <Field label="远程目录" hint="文件会写到这里，例如 images">
                  <input
                    value={form.basePath}
                    onChange={(e) => set({ basePath: e.target.value })}
                    className="input font-mono text-[12px]"
                    placeholder="images"
                  />
                </Field>
                <Field label="账号">
                  <input
                    value={form.username}
                    onChange={(e) => set({ username: e.target.value })}
                    className="input"
                    autoComplete="off"
                  />
                </Field>
                <Field label="密码">
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => set({ password: e.target.value })}
                    className="input"
                    placeholder="留空则不修改"
                    autoComplete="new-password"
                  />
                </Field>
                {form.driver === 'ftp' && (
                  <div className="flex items-end pb-2">
                    <Toggle
                      checked={form.ftpSecure}
                      onChange={(v) => set({ ftpSecure: v })}
                      label="FTPS"
                      description="显式 TLS，端口通常为 21 或 990"
                    />
                  </div>
                )}
              </div>
            )}

            {form.driver === 'sftp' && (
              <Field label="私钥（可选）" hint="填写后优先于密码；支持 OpenSSH 格式，粘贴完整内容">
                <textarea
                  value={form.privateKey}
                  onChange={(e) => set({ privateKey: e.target.value })}
                  rows={4}
                  className="input resize-none font-mono text-[11.5px]"
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                />
              </Field>
            )}

            {form.driver === 'webdav' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="服务地址" hint="含协议，例如 https://dav.example.com/remote.php/dav/files/me">
                  <input
                    value={form.davUrl}
                    onChange={(e) => set({ davUrl: e.target.value })}
                    className="input font-mono text-[12px]"
                    placeholder="https://dav.example.com/dav"
                  />
                </Field>
                <Field label="子目录" hint="选填">
                  <input
                    value={form.basePath}
                    onChange={(e) => set({ basePath: e.target.value })}
                    className="input font-mono text-[12px]"
                    placeholder="images"
                  />
                </Field>
                <Field label="账号">
                  <input
                    value={form.username}
                    onChange={(e) => set({ username: e.target.value })}
                    className="input"
                    autoComplete="off"
                  />
                </Field>
                <Field label="密码">
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => set({ password: e.target.value })}
                    className="input"
                    placeholder="留空则不修改"
                    autoComplete="new-password"
                  />
                </Field>
              </div>
            )}

            {form.driver === 's3' && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => set({ endpoint: p.endpoint, region: p.region })}
                      className="chip transition hover:border-accent/40 hover:text-accent"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Endpoint">
                    <input
                      value={form.endpoint}
                      onChange={(e) => set({ endpoint: e.target.value })}
                      className="input font-mono text-[12px]"
                      placeholder="https://oss-cn-hangzhou.aliyuncs.com"
                    />
                  </Field>
                  <Field label="Region">
                    <input
                      value={form.region}
                      onChange={(e) => set({ region: e.target.value })}
                      className="input font-mono text-[12px]"
                      placeholder="auto"
                    />
                  </Field>
                  <Field label="Bucket">
                    <input
                      value={form.bucket}
                      onChange={(e) => set({ bucket: e.target.value })}
                      className="input font-mono text-[12px]"
                    />
                  </Field>
                  <Field label="Access Key ID">
                    <input
                      value={form.access_key_id}
                      onChange={(e) => set({ access_key_id: e.target.value })}
                      className="input font-mono text-[12px]"
                    />
                  </Field>
                  <Field label="Secret Access Key" hint={form.id ? '留空表示不修改已保存的密钥' : undefined}>
                    <input
                      type="password"
                      value={form.secret_access_key}
                      onChange={(e) => set({ secret_access_key: e.target.value })}
                      className="input font-mono text-[12px]"
                      placeholder={form.id ? '••••••••' : ''}
                    />
                  </Field>
                  <Field label="CDN / 加速域名" hint="选填。填了之后图片链接会走这个域名">
                    <input
                      value={form.cdn_url}
                      onChange={(e) => set({ cdn_url: e.target.value })}
                      className="input font-mono text-[12px]"
                      placeholder="https://cdn.example.com"
                    />
                  </Field>
                </div>
                <Toggle
                  checked={form.force_path_style}
                  onChange={(v) => set({ force_path_style: v })}
                  label="强制 Path Style"
                  description="MinIO、部分自建网关需要开启；云厂商一般保持开启即可"
                />
              </>
            )}

            {form.driver === 'qiniu' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Bucket">
                  <input
                    value={form.bucket}
                    onChange={(e) => set({ bucket: e.target.value })}
                    className="input font-mono text-[12px]"
                  />
                </Field>
                <Field label="存储区域" hint="华东 z0 / 华北 z1 / 华南 z2 / 北美 na0 / 东南亚 as0">
                  <select value={form.region || 'z0'} onChange={(e) => set({ region: e.target.value })} className="input">
                    <option value="z0">华东（z0）</option>
                    <option value="z1">华北（z1）</option>
                    <option value="z2">华南（z2）</option>
                    <option value="cn-east-2">华东 2（cn-east-2）</option>
                    <option value="na0">北美（na0）</option>
                    <option value="as0">东南亚（as0）</option>
                  </select>
                </Field>
                <Field label="AccessKey">
                  <input
                    value={form.access_key_id}
                    onChange={(e) => set({ access_key_id: e.target.value })}
                    className="input font-mono text-[12px]"
                  />
                </Field>
                <Field label="SecretKey" hint={form.id ? '留空表示不修改已保存的密钥' : undefined}>
                  <input
                    type="password"
                    value={form.secret_access_key}
                    onChange={(e) => set({ secret_access_key: e.target.value })}
                    className="input font-mono text-[12px]"
                    placeholder={form.id ? '••••••••' : ''}
                  />
                </Field>
                <Field label="远程目录" hint="选填">
                  <input
                    value={form.basePath}
                    onChange={(e) => set({ basePath: e.target.value })}
                    className="input font-mono text-[12px]"
                    placeholder="images"
                  />
                </Field>
              </div>
            )}

            {form.driver === 'upyun' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Bucket / 服务名">
                  <input
                    value={form.bucket}
                    onChange={(e) => set({ bucket: e.target.value })}
                    className="input font-mono text-[12px]"
                  />
                </Field>
                <Field label="操作员账号">
                  <input
                    value={form.username}
                    onChange={(e) => set({ username: e.target.value })}
                    className="input"
                    autoComplete="off"
                  />
                </Field>
                <Field label="操作员密码" hint={form.id ? '留空表示不修改已保存的密码' : undefined}>
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => set({ password: e.target.value })}
                    className="input"
                    placeholder={form.id ? '••••••••' : ''}
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="远程目录" hint="选填">
                  <input
                    value={form.basePath}
                    onChange={(e) => set({ basePath: e.target.value })}
                    className="input font-mono text-[12px]"
                    placeholder="images"
                  />
                </Field>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="公开访问域名"
                hint={
                  form.driver === 'ftp' || form.driver === 'sftp' || form.driver === 'webdav'
                    ? '必填。这类驱动没有默认公网地址，填图片对外访问的前缀（通常是对象存储/反代域名 + 远程目录）'
                    : '选填。留空则按驱动生成默认地址'
                }
              >
                <input
                  value={form.public_url}
                  onChange={(e) => set({ public_url: e.target.value })}
                  className="input font-mono text-[12px]"
                  placeholder="https://img.example.com"
                />
              </Field>
              <Field label="路径模板" hint="可用变量：{Y} {m} {d} {H} {hash} {ext} {rand}">
                <input
                  value={form.path_template}
                  onChange={(e) => set({ path_template: e.target.value })}
                  className="input font-mono text-[12px]"
                />
              </Field>
            </div>

            <div>
              <span className="mb-1.5 block text-[11.5px] font-medium text-ink-soft">可用角色组</span>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {groups.map((g) => {
                  const checked = form.role_group_ids.includes(g.id);
                  return (
                    <label
                      key={g.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-line-soft px-3 py-2 text-[12px]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          set({
                            role_group_ids: e.target.checked
                              ? [...form.role_group_ids, g.id]
                              : form.role_group_ids.filter((id) => id !== g.id),
                          })
                        }
                        className="h-3.5 w-3.5 accent-[#5b54ff]"
                      />
                      <span className="truncate">{g.name}</span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10.5px] text-muted">不勾选时该存储对所有角色组开放。</p>
            </div>

            <div className="border-t border-line-soft pt-2">
              <Toggle checked={form.enabled} onChange={(v) => set({ enabled: v })} label="启用该存储" />
              <Toggle
                checked={form.is_default}
                onChange={(v) => set({ is_default: v })}
                label="设为默认存储"
                description="新上传默认写入该存储"
              />
            </div>

            <button type="button" onClick={() => void test()} disabled={testing} className="btn-outline w-full">
              {testing ? '正在测试…' : '测试连接（写入 → 读取 → 删除）'}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from '@/lib/toast';
import { Field, Section, Toggle } from './ui';

type WatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center' | 'tile';

type Config = {
  site_name: string;
  site_description: string;
  allow_register: boolean;
  default_role_group: number;
  guest_upload: boolean;
  guest_captcha: boolean;
  guest_gallery: boolean;
  guest_group_id: number;
  explore_enabled: boolean;
  home_showcase: boolean;
  anti_hotlink: { enabled: boolean; allowEmpty: boolean; domains: string[] };
  watermark: {
    enabled: boolean;
    type: 'text' | 'image';
    text: string;
    image: string;
    position: WatermarkPosition;
    opacity: number;
    scale: number;
    margin: number;
    color: string;
  };
};

type GroupBrief = {
  id: number;
  name: string;
  max_file_size: number;
  rate_per_day: number;
  retention_days: number;
  allow_guest: boolean;
};

const POSITIONS: { value: WatermarkPosition; label: string }[] = [
  { value: 'bottom-right', label: '右下角' },
  { value: 'bottom-left', label: '左下角' },
  { value: 'top-right', label: '右上角' },
  { value: 'top-left', label: '左上角' },
  { value: 'center', label: '居中' },
  { value: 'tile', label: '平铺' },
];

function parse(raw: Record<string, string>): Config {
  const safe = <T,>(value: string | undefined, fallback: T): T => {
    try {
      return value ? ({ ...fallback, ...JSON.parse(value) } as T) : fallback;
    } catch {
      return fallback;
    }
  };
  return {
    site_name: raw.site_name || '云雀 Lark',
    site_description: raw.site_description || '',
    allow_register: raw.allow_register !== '0',
    default_role_group: Number(raw.default_role_group) || 1,
    guest_upload: raw.guest_upload === '1',
    guest_captcha: raw.guest_captcha === '1',
    guest_gallery: raw.guest_gallery === '1',
    guest_group_id: Number(raw.guest_group_id) || 0,
    explore_enabled: raw.explore_enabled !== '0',
    home_showcase: raw.home_showcase !== '0',
    anti_hotlink: safe(raw.anti_hotlink, { enabled: false, allowEmpty: true, domains: [] }),
    watermark: safe(raw.watermark, {
      enabled: false,
      type: 'text' as const,
      text: '',
      image: '',
      position: 'bottom-right' as WatermarkPosition,
      opacity: 55,
      scale: 4,
      margin: 24,
      color: '#ffffff',
    }),
  };
}

export function SettingsPanel() {
  const [config, setConfig] = useState<Config | null>(null);
  const [groups, setGroups] = useState<GroupBrief[]>([]);
  const [domainText, setDomainText] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void (async () => {
      const [sRes, gRes] = await Promise.all([
        fetch('/api/v2/admin/settings', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/v2/admin/groups', { cache: 'no-store' }).then((r) => r.json()),
      ]);
      if (sRes.status === 'success') {
        const parsed = parse(sRes.data);
        setConfig(parsed);
        setDomainText(parsed.anti_hotlink.domains.join('\n'));
      } else {
        toast(sRes.message || '加载设置失败', 'error');
      }
      if (gRes.status === 'success') setGroups(gRes.data);
    })();
  }, []);

  async function save() {
    if (!config) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v2/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...config,
          anti_hotlink: {
            ...config.anti_hotlink,
            domains: domainText
              .split(/\n|,/)
              .map((d) => d.trim())
              .filter(Boolean),
          },
        }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '保存失败', 'error');
      toast('设置已保存');
    } finally {
      setBusy(false);
    }
  }

  async function uploadMark(file: File) {
    if (file.size > 4 * 1024 * 1024) return toast('水印图请控制在 4 MB 以内', 'error');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/v2/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '上传失败', 'error');
      setConfig((prev) =>
        prev ? { ...prev, watermark: { ...prev.watermark, image: json.data.pathname } } : prev,
      );
      toast('水印图已上传');
    } finally {
      setUploading(false);
    }
  }

  if (!config) {
    return (
      <div className="space-y-3">
        <div className="skeleton h-40 rounded-2xl" />
        <div className="skeleton h-40 rounded-2xl" />
      </div>
    );
  }

  const setWm = (patch: Partial<Config['watermark']>) =>
    setConfig({ ...config, watermark: { ...config.watermark, ...patch } });
  const setHot = (patch: Partial<Config['anti_hotlink']>) =>
    setConfig({ ...config, anti_hotlink: { ...config.anti_hotlink, ...patch } });

  return (
    <div className="space-y-4">
      <Section title="站点" description="站点名称会显示在登录页、侧边栏与分享页。">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="站点名称">
            <input
              value={config.site_name}
              onChange={(e) => setConfig({ ...config, site_name: e.target.value })}
              className="input"
            />
          </Field>
          <Field label="站点副标题">
            <input
              value={config.site_description}
              onChange={(e) => setConfig({ ...config, site_description: e.target.value })}
              className="input"
              placeholder="一句话介绍"
            />
          </Field>
        </div>
        <div className="mt-3 space-y-1">
          <Toggle
            checked={config.allow_register}
            onChange={(v) => setConfig({ ...config, allow_register: v })}
            label="开放注册"
            description="关闭后 /register 与注册接口都会拒绝新用户"
          />
          <Toggle
            checked={config.explore_enabled}
            onChange={(v) =>
              setConfig({ ...config, explore_enabled: v, home_showcase: v ? config.home_showcase : false })
            }
            label="开放图片广场"
            description="未登录也能浏览公开图片（/explore）。关闭后广场入口与页面都不可用"
          />
          {config.explore_enabled && (
            <Toggle
              checked={config.home_showcase}
              onChange={(v) => setConfig({ ...config, home_showcase: v })}
              label="首页展示最新上传"
              description="在未登录首页底部展示 12 张公开图片"
            />
          )}
          <div className="flex items-center justify-between gap-4 py-2">
            <div>
              <div className="text-[12.5px] font-medium">默认角色组</div>
              <div className="mt-0.5 text-[11px] text-muted">新注册用户自动归入</div>
            </div>
            <select
              value={config.default_role_group}
              onChange={(e) => setConfig({ ...config, default_role_group: Number(e.target.value) })}
              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] outline-none focus:border-accent/60"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Section>

      <Section
        title="游客上传"
        description="无需注册即可上传，图片归入内置访客账号，可在图片库中单独筛选、清理。"
      >
        <Toggle
          checked={config.guest_upload}
          onChange={(v) => setConfig({ ...config, guest_upload: v })}
          label="开放游客上传"
          description="开启后公开页 /upload 对外可用；按 IP 限制频率与每日次数"
        />

        {config.guest_upload && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-soft bg-[#fbfaf7] px-3 py-2.5">
              <div>
                <div className="text-[12.5px] font-medium">游客角色组</div>
                <div className="mt-0.5 text-[11px] text-muted">
                  容量、单张大小、每日次数、保留天数都取自该组
                </div>
              </div>
              <select
                value={config.guest_group_id}
                onChange={(e) => setConfig({ ...config, guest_group_id: Number(e.target.value) })}
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] outline-none focus:border-accent/60"
              >
                <option value={0}>自动创建「游客」组</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const group = groups.find((g) => g.id === config.guest_group_id);
              if (!group) {
                return (
                  <p className="text-[11px] leading-relaxed text-muted">
                    默认游客组：单张 5 MB、每人每分钟 10 张、每日 50 张、保留 30 天。
                  </p>
                );
              }
              return (
                <p className="text-[11px] leading-relaxed text-muted">
                  {group.name}：单张 {Math.round(group.max_file_size / 1024 / 1024)} MB · 每日{' '}
                  {group.rate_per_day > 0 ? `${group.rate_per_day} 张` : '不限'} ·{' '}
                  {group.retention_days > 0 ? `保留 ${group.retention_days} 天` : '永久保存'}
                </p>
              );
            })()}

            <Toggle
              checked={config.guest_captcha}
              onChange={(v) => setConfig({ ...config, guest_captcha: v })}
              label="上传前回答算术题"
              description="被刷时再开；默认靠 IP 限流即可"
            />
            <Toggle
              checked={config.guest_gallery}
              onChange={(v) => setConfig({ ...config, guest_gallery: v })}
              label="公开页展示最近上传"
              description="在 /upload 底部展示 8 张最新公开图片"
            />

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line-soft bg-[#fbfaf7] px-3 py-2.5">
              <span className="font-mono text-[11.5px] text-ink-soft">/upload</span>
              <span className="text-[11px] text-muted">公开上传页</span>
              <div className="ml-auto flex gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const url = `${window.location.origin}/upload`;
                    try {
                      await navigator.clipboard.writeText(url);
                      toast('链接已复制');
                    } catch {
                      toast(url, 'info');
                    }
                  }}
                  className="rounded-md border border-line px-2 py-1 text-[11px] transition hover:bg-black/[0.03]"
                >
                  复制链接
                </button>
                <a
                  href="/upload"
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md border border-line px-2 py-1 text-[11px] transition hover:bg-black/[0.03]"
                >
                  打开
                </a>
              </div>
            </div>
          </div>
        )}
      </Section>

      <Section
        title="防盗链"
        description="只校验公开图片。签名地址（后台可生成）始终放行，站内引用与分享页不受影响。"
      >
        <Toggle
          checked={config.anti_hotlink.enabled}
          onChange={(v) => setHot({ enabled: v })}
          label="启用 Referer 白名单"
          description="开启后，仅允许下列域名引用图片"
        />
        {config.anti_hotlink.enabled && (
          <>
            <Toggle
              checked={config.anti_hotlink.allowEmpty}
              onChange={(v) => setHot({ allowEmpty: v })}
              label="允许空 Referer"
              description="浏览器直接打开图片、App 内查看时 Referer 为空。关闭更严格，但会挡掉一部分正常访问"
            />
            <Field
              label="允许的域名"
              hint="每行一个，支持通配写法 *.example.com。不填则除站内与签名地址外全部拒绝"
              className="mt-2"
            >
              <textarea
                value={domainText}
                onChange={(e) => setDomainText(e.target.value)}
                rows={4}
                className="input font-mono text-[12px] leading-relaxed"
                placeholder={'example.com\n*.example.com\nblog.example.org'}
              />
            </Field>
          </>
        )}
      </Section>

      <Section title="水印" description="上传时合成到图片上。GIF 会自动跳过以保留动画；处理失败会回退为原图，不影响上传。">
        <Toggle
          checked={config.watermark.enabled}
          onChange={(v) => setWm({ enabled: v })}
          label="启用上传水印"
          description="开启后同一文件的秒传会暂时失效，以保证成品与水印配置一致"
        />

        {config.watermark.enabled && (
          <div className="mt-3 space-y-4">
            <div className="flex gap-1.5">
              {(['text', 'image'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setWm({ type: t })}
                  className={`rounded-lg border px-3 py-1.5 text-[12px] transition ${
                    config.watermark.type === t
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-line text-ink-soft hover:bg-black/[0.02]'
                  }`}
                >
                  {t === 'text' ? '文字水印' : '图片水印'}
                </button>
              ))}
            </div>

            {config.watermark.type === 'text' ? (
              <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                <Field label="水印文字">
                  <input
                    value={config.watermark.text}
                    onChange={(e) => setWm({ text: e.target.value })}
                    className="input"
                    placeholder="© example.com"
                  />
                </Field>
                <Field label="颜色">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={config.watermark.color}
                      onChange={(e) => setWm({ color: e.target.value })}
                      className="h-9 w-10 cursor-pointer rounded-lg border border-line bg-surface p-0.5"
                    />
                    <input
                      value={config.watermark.color}
                      onChange={(e) => setWm({ color: e.target.value })}
                      className="input font-mono text-[11.5px]"
                    />
                  </div>
                </Field>
              </div>
            ) : (
              <div>
                <span className="mb-1.5 block text-[11.5px] font-medium text-ink-soft">水印图片</span>
                <div className="flex items-center gap-2">
                  <input
                    value={config.watermark.image}
                    onChange={(e) => setWm({ image: e.target.value })}
                    className="input font-mono text-[11.5px]"
                    placeholder="图片路径，可直接上传"
                  />
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void uploadMark(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="btn-outline shrink-0"
                  >
                    {uploading ? '上传中…' : '上传'}
                  </button>
                </div>
                <p className="mt-1.5 text-[10.5px] text-muted">建议使用透明背景 PNG。</p>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="位置">
                <select
                  value={config.watermark.position}
                  onChange={(e) => setWm({ position: e.target.value as WatermarkPosition })}
                  className="input"
                >
                  {POSITIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="尺寸" hint="相对图片宽度的百分比">
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={1}
                    max={40}
                    value={config.watermark.scale}
                    onChange={(e) => setWm({ scale: Number(e.target.value) })}
                    className="w-full accent-[#5b54ff]"
                  />
                  <span className="w-10 shrink-0 text-right text-[11.5px] tabular-nums text-muted">
                    {config.watermark.scale}%
                  </span>
                </div>
              </Field>
              <Field label="不透明度">
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={config.watermark.opacity}
                    onChange={(e) => setWm({ opacity: Number(e.target.value) })}
                    className="w-full accent-[#5b54ff]"
                  />
                  <span className="w-10 shrink-0 text-right text-[11.5px] tabular-nums text-muted">
                    {config.watermark.opacity}%
                  </span>
                </div>
              </Field>
              <Field label="边距（像素）">
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={config.watermark.margin}
                  onChange={(e) => setWm({ margin: Number(e.target.value) || 0 })}
                  className="input"
                />
              </Field>
            </div>
          </div>
        )}
      </Section>

      <div className="sticky bottom-4 flex justify-end">
        <button onClick={() => void save()} disabled={busy} className="btn-primary shadow-lg">
          {busy ? '保存中…' : '保存设置'}
        </button>
      </div>
    </div>
  );
}

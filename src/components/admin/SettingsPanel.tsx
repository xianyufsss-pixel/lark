'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from '@/lib/toast';
import { Field, Section, Toggle } from './ui';

type WatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center' | 'tile';

type Config = {
  site_name: string;
  site_description: string;
  cdn_domain: string;
  theme_pack: string;
  link_params: string;
  allow_register: boolean;
  single_user_mode: boolean;
  invite_enabled: boolean;
  email_domain_blacklist: string;
  default_role_group: number;
  guest_upload: boolean;
  guest_captcha: boolean;
  guest_gallery: boolean;
  guest_group_id: number;
  explore_enabled: boolean;
  home_showcase: boolean;
  email_verify: boolean;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_pass: string;
  smtp_pass_set: string;
  smtp_secure: boolean;
  mail_from: string;
  mail_from_name: string;
  mail_drivers: string[];
  mailgun_domain: string;
  mailgun_from: string;
  mailgun_key: string;
  postmark_from: string;
  postmark_key: string;
  ses_region: string;
  ses_from: string;
  ses_key: string;
  ses_secret: string;
  site_notice: {
    enabled: boolean;
    text: string;
    level: 'info' | 'warn' | 'success';
    link: string;
    linkText: string;
  };
  appearance: {
    logoUrl: string;
    faviconUrl: string;
    accent: string;
    palette: {
      canvas: string; surface: string; ink: string; inkSoft: string; muted: string;
      line: string; accent: string; danger: string; radius: string; font: string;
    };
    icp: string;
    footerLinks: { label: string; url: string }[];
    customCss: string;
  };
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
    offsetX: number;
    offsetY: number;
    rotate: number;
    tileGap: number;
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
    cdn_domain: raw.cdn_domain || '',
    theme_pack: raw.theme_pack || 'default',
    link_params: raw.link_params || '',
    allow_register: raw.allow_register !== '0',
    single_user_mode: raw.single_user_mode === '1',
    invite_enabled: raw.invite_enabled === '1',
    email_domain_blacklist: raw.email_domain_blacklist || '',
    default_role_group: Number(raw.default_role_group) || 1,
    guest_upload: raw.guest_upload === '1',
    guest_captcha: raw.guest_captcha === '1',
    guest_gallery: raw.guest_gallery === '1',
    guest_group_id: Number(raw.guest_group_id) || 0,
    explore_enabled: raw.explore_enabled !== '0',
    home_showcase: raw.home_showcase !== '0',
    email_verify: raw.email_verify === '1',
    smtp_host: raw.smtp_host || '',
    smtp_port: Number(raw.smtp_port) || 465,
    smtp_user: raw.smtp_user || '',
    smtp_pass: '',
    smtp_pass_set: raw.smtp_pass_set || '0',
    smtp_secure: raw.smtp_secure !== '0',
    mail_from: raw.mail_from || '',
    mail_from_name: raw.mail_from_name || '',
    mail_drivers: (() => {
      try {
        const p = JSON.parse(raw.mail_drivers || '["smtp"]');
        return Array.isArray(p) ? p : ['smtp'];
      } catch {
        return ['smtp'];
      }
    })(),
    mailgun_domain: raw.mailgun_domain || '',
    mailgun_from: raw.mailgun_from || '',
    mailgun_key: '',
    postmark_from: raw.postmark_from || '',
    postmark_key: '',
    ses_region: raw.ses_region || '',
    ses_from: raw.ses_from || '',
    ses_key: '',
    ses_secret: '',
    site_notice: safe(raw.site_notice, {
      enabled: false,
      text: '',
      level: 'info' as const,
      link: '',
      linkText: '',
    }),
    appearance: safe(raw.appearance, {
      logoUrl: '',
      faviconUrl: '',
      accent: '',
      palette: {
        canvas: '', surface: '', ink: '', inkSoft: '', muted: '',
        line: '', accent: '', danger: '', radius: '', font: '',
      },
      icp: '',
      footerLinks: [] as { label: string; url: string }[],
      customCss: '',
    }),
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
      offsetX: 0,
      offsetY: 0,
      rotate: 0,
      tileGap: 1,
    }),
  };
}

export function SettingsPanel() {
  const [restoring, setRestoring] = useState(false);

  async function restore(file: File) {
    if (!window.confirm(`用「${file.name}」覆盖当前全部数据？此操作不可撤销。`)) return;
    setRestoring(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/v2/admin/backup', { method: 'POST', body: fd });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '恢复失败');
      toast(`已恢复 ${json.data.tables.length} 张表、${json.data.rows} 行数据`);
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      toast(err instanceof Error ? err.message : '恢复失败', 'error');
    } finally {
      setRestoring(false);
    }
  }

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

  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState('');

  async function sendTest() {
    setTesting(true);
    try {
      const res = await fetch('/api/v2/admin/mail-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testTo.trim() }),
      });
      const json = await res.json();
      if (!res.ok || json.status === 'error') throw new Error(json.message || '发送失败');
      toast(`测试邮件已发往 ${json.data.to}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '发送失败', 'error');
    } finally {
      setTesting(false);
    }
  }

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
  const setLook = (patch: Partial<Config['appearance']>) =>
    setConfig({ ...config, appearance: { ...config.appearance, ...patch } });
  const setPalette = (patch: Partial<Config['appearance']['palette']>) =>
    setConfig({
      ...config,
      appearance: { ...config.appearance, palette: { ...config.appearance.palette, ...patch } },
    });
  const setNotice = (patch: Partial<Config['site_notice']>) =>
    setConfig({ ...config, site_notice: { ...config.site_notice, ...patch } });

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
          <Field label="CDN 加速域名">
            <input
              value={config.cdn_domain}
              onChange={(e) => setConfig({ ...config, cdn_domain: e.target.value })}
              className="input"
              placeholder="https://cdn.example.com（留空用本站）"
            />
          </Field>
          <Field label="自定义链接参数">
            <input
              value={config.link_params}
              onChange={(e) => setConfig({ ...config, link_params: e.target.value })}
              className="input"
              placeholder="例如 ?x-oss-process=image/quality,q_80"
            />
          </Field>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          CDN 域名会把本地图片的直链替换为加速域名；自定义参数会追加到所有复制的外链后面，适合接入云处理或防盗链参数。
        </p>
        <div className="mt-3 space-y-1">
          <Toggle
            checked={config.allow_register}
            onChange={(v) => setConfig({ ...config, allow_register: v })}
            label="开放注册"
            description="关闭后 /register 与注册接口都会拒绝新用户"
          />
          <Toggle
            checked={config.single_user_mode}
            onChange={(v) => setConfig({ ...config, single_user_mode: v })}
            label="单用户模式"
            description="站点仅供一人使用：隐藏注册入口并拒绝一切注册（优先于「开放注册」）"
          />
          <Toggle
            checked={config.invite_enabled}
            onChange={(v) => setConfig({ ...config, invite_enabled: v })}
            label="邀请码注册"
            description="开启后注册必须填写有效邀请码（一码一用）；在「安全」页生成邀请码"
          />
          <div className="flex items-center justify-between gap-4 py-2">
            <div>
              <div className="text-[12.5px] font-medium">邮箱域名黑名单</div>
              <div className="mt-0.5 text-[11px] text-muted">逗号分隔，禁止临时邮箱等批量注册</div>
            </div>
            <input
              value={config.email_domain_blacklist}
              onChange={(e) => setConfig({ ...config, email_domain_blacklist: e.target.value })}
              className="input h-9 w-64 font-mono text-[12px]"
              placeholder="mailinator.com, temp-mail.org"
            />
          </div>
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
        title="外观"
        description="品牌元素会应用到首页、广场、分享页与登录页。所有改动保存后立即生效，无需重启。"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Logo 地址" hint="建议 1:1 方形 PNG/SVG；留空使用内置图标">
            <input
              value={config.appearance.logoUrl}
              onChange={(e) => setLook({ logoUrl: e.target.value })}
              className="input font-mono text-[12px]"
              placeholder="https://example.com/logo.png"
            />
          </Field>
          <Field label="Favicon 地址" hint="浏览器标签页图标，建议 32×32 或 180×180">
            <input
              value={config.appearance.faviconUrl}
              onChange={(e) => setLook({ faviconUrl: e.target.value })}
              className="input font-mono text-[12px]"
              placeholder="/favicon.ico"
            />
          </Field>
          <Field label="主题色" hint="影响按钮、链接与选中态；留空使用默认靛蓝">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={config.appearance.accent || '#4b46e0'}
                onChange={(e) => setLook({ accent: e.target.value })}
                className="h-9 w-12 cursor-pointer rounded-md border border-line bg-surface p-0.5"
              />
              <input
                value={config.appearance.accent}
                onChange={(e) => setLook({ accent: e.target.value })}
                className="input font-mono text-[12px]"
                placeholder="#4b46e0（留空用默认）"
              />
              {config.appearance.accent && (
                <button
                  onClick={() => setLook({ accent: '' })}
                  className="shrink-0 text-[11px] text-muted underline"
                >
                  重置
                </button>
              )}
            </div>
          </Field>
          <Field label="前台主题包" hint="整套前台视觉风格，保存后立即生效">
            <select
              value={config.theme_pack}
              onChange={(e) => setConfig({ ...config, theme_pack: e.target.value })}
              className="input h-9"
            >
              <option value="default">云雀 default（暖沙色）</option>
              <option value="classic">经典 classic（深海蓝 · 兰空风）</option>
              <option value="midnight">暗夜 midnight（常驻深色）</option>
              <option value="sakura">樱花 sakura（粉白 · 玫瑰红）</option>
              <option value="forest">森林 forest（苔绿 · 松绿）</option>
              <option value="ocean">海洋 ocean（冷蓝 · 海蓝）</option>
              <option value="mono">极简 mono（黑白灰）</option>
              <option value="sunset">暖阳 sunset（奶油黄 · 橙红）</option>
            </select>
          </Field>
          <Field label="完整配色方案（自定义主题）" hint="逐项覆盖主题包配色，留空的项自动沿用上方所选主题包；保存后立即生效">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {([
                ['canvas', '页面底色'], ['surface', '卡片底色'], ['ink', '正文颜色'],
                ['inkSoft', '次要文字'], ['muted', '弱化文字'], ['line', '描边色'],
                ['accent', '强调色'], ['danger', '危险色'],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 rounded-lg border border-line bg-[#fbfaf7] px-2 py-1.5 text-[11.5px]">
                  <input
                    type="color"
                    value={config.appearance.palette[key] || '#888888'}
                    onChange={(e) => setPalette({ [key]: e.target.value })}
                    className="h-6 w-8 cursor-pointer rounded border border-line bg-surface p-0"
                  />
                  <span className="shrink-0">{label}</span>
                  {config.appearance.palette[key] && (
                    <button onClick={() => setPalette({ [key]: '' })} className="ml-auto text-[10px] text-muted underline">清</button>
                  )}
                </label>
              ))}
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-[12px]">
                全局圆角
                <input
                  value={config.appearance.palette.radius}
                  onChange={(e) => setPalette({ radius: e.target.value })}
                  className="input h-9"
                  placeholder="如 12px（留空沿用主题包）"
                />
              </label>
              <label className="flex items-center gap-2 text-[12px]">
                正文字体
                <input
                  value={config.appearance.palette.font}
                  onChange={(e) => setPalette({ font: e.target.value })}
                  className="input h-9"
                  placeholder="如 'Noto Sans SC', sans-serif"
                />
              </label>
            </div>
          </Field>
          <Field label="备案号" hint="显示在页脚，例如 京ICP备00000000号">
            <input
              value={config.appearance.icp}
              onChange={(e) => setLook({ icp: e.target.value })}
              className="input"
              maxLength={80}
            />
          </Field>
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11.5px] font-medium text-ink-soft">页脚链接</span>
            {config.appearance.footerLinks.length < 6 && (
              <button
                onClick={() =>
                  setLook({ footerLinks: [...config.appearance.footerLinks, { label: '', url: '' }] })
                }
                className="text-[11px] text-accent hover:underline"
              >
                + 添加
              </button>
            )}
          </div>
          <div className="space-y-2">
            {config.appearance.footerLinks.map((link, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  value={link.label}
                  onChange={(e) => {
                    const next = [...config.appearance.footerLinks];
                    next[i] = { ...next[i], label: e.target.value };
                    setLook({ footerLinks: next });
                  }}
                  className="input w-[130px] shrink-0"
                  placeholder="名称"
                  maxLength={20}
                />
                <input
                  value={link.url}
                  onChange={(e) => {
                    const next = [...config.appearance.footerLinks];
                    next[i] = { ...next[i], url: e.target.value };
                    setLook({ footerLinks: next });
                  }}
                  className="input font-mono text-[12px]"
                  placeholder="https://"
                />
                <button
                  onClick={() =>
                    setLook({ footerLinks: config.appearance.footerLinks.filter((_, j) => j !== i) })
                  }
                  className="shrink-0 rounded-md px-2 py-1 text-[11px] text-danger hover:bg-danger/5"
                >
                  删除
                </button>
              </div>
            ))}
            {config.appearance.footerLinks.length === 0 && (
              <p className="text-[11px] text-muted">没有链接。可以放备案、文档、GitHub 等。</p>
            )}
          </div>
        </div>

        <div className="mt-4">
          <Field label="自定义 CSS" hint="会注入到全站 head，慎用；写错了可能影响页面显示">
            <textarea
              value={config.appearance.customCss}
              onChange={(e) => setLook({ customCss: e.target.value })}
              rows={4}
              className="input resize-y font-mono text-[11.5px]"
              placeholder=".site-hero h1 { letter-spacing: -0.02em; }"
            />
          </Field>
        </div>
      </Section>

      <Section
        title="站点公告"
        description="开启后会在首页、广场和所有公开页顶部显示一条公告。访客点关闭后不再打扰，文案一改就会重新出现。"
      >
        <Toggle
          checked={config.site_notice.enabled}
          onChange={(v) => setNotice({ enabled: v })}
          label="显示公告条"
          description="适合发布维护通知、活动或新功能说明"
        />
        {config.site_notice.enabled && (
          <div className="mt-3 space-y-3">
            <Field label="公告内容" hint="最多 300 字，支持换行">
              <textarea
                value={config.site_notice.text}
                onChange={(e) => setNotice({ text: e.target.value })}
                rows={3}
                maxLength={300}
                className="input resize-none"
                placeholder="例如：本站将于本周六 02:00–04:00 进行存储迁移，期间上传可能失败。"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="级别">
                <select
                  value={config.site_notice.level}
                  onChange={(e) => setNotice({ level: e.target.value as Config['site_notice']['level'] })}
                  className="input"
                >
                  <option value="info">普通</option>
                  <option value="warn">提醒</option>
                  <option value="success">好消息</option>
                </select>
              </Field>
              <Field label="跳转链接" hint="选填，站内路径或完整 URL">
                <input
                  value={config.site_notice.link}
                  onChange={(e) => setNotice({ link: e.target.value })}
                  className="input font-mono text-[12px]"
                  placeholder="/docs"
                />
              </Field>
              <Field label="链接文案" hint="留空显示「查看详情」">
                <input
                  value={config.site_notice.linkText}
                  onChange={(e) => setNotice({ linkText: e.target.value })}
                  className="input"
                  maxLength={30}
                />
              </Field>
            </div>
            {config.site_notice.text.trim() && (
              <div className="rounded-lg border border-line-soft p-2.5">
                <div className="mb-1 text-[10.5px] uppercase tracking-wide text-muted">效果预览</div>
                <div
                  className={`flex items-start gap-2 rounded-md px-2.5 py-1.5 ${
                    config.site_notice.level === 'warn'
                      ? 'bg-[#fdf5e7] text-[#8a6323]'
                      : config.site_notice.level === 'success'
                        ? 'bg-[#eef7f1] text-[#2b6b47]'
                        : 'bg-[#eef2fb] text-[#2b4a86]'
                  }`}
                >
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" />
                  <p className="whitespace-pre-wrap text-[12px] leading-[19px]">{config.site_notice.text}</p>
                </div>
              </div>
            )}
          </div>
        )}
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

      <Section
        title="邮件与验证"
        description="找回密码、邮箱验证都依赖 SMTP。未配置时，用户忘记密码只能由管理员手动重置。"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="SMTP 主机" hint="例如 smtp.qq.com、smtp.gmail.com">
            <input
              className="input h-9"
              value={config.smtp_host}
              onChange={(e) => setConfig({ ...config, smtp_host: e.target.value })}
              placeholder="smtp.example.com"
            />
          </Field>
          <Field label="端口">
            <input
              className="input h-9"
              type="number"
              value={config.smtp_port}
              onChange={(e) => setConfig({ ...config, smtp_port: Number(e.target.value) })}
              placeholder="465"
            />
          </Field>
          <Field label="账号">
            <input
              className="input h-9"
              value={config.smtp_user}
              onChange={(e) => setConfig({ ...config, smtp_user: e.target.value })}
              placeholder="noreply@example.com"
              autoComplete="off"
            />
          </Field>
          <Field
            label="密码 / 授权码"
            hint={config.smtp_pass_set === '1' ? '已保存，留空表示不修改' : '多数邮箱需要填授权码而非登录密码'}
          >
            <input
              className="input h-9"
              type="password"
              value={config.smtp_pass}
              onChange={(e) => setConfig({ ...config, smtp_pass: e.target.value })}
              placeholder={config.smtp_pass_set === '1' ? '••••••••' : '授权码'}
              autoComplete="new-password"
            />
          </Field>
          <Field label="发件地址" hint="留空则使用上面的账号">
            <input
              className="input h-9"
              value={config.mail_from}
              onChange={(e) => setConfig({ ...config, mail_from: e.target.value })}
              placeholder="noreply@example.com"
            />
          </Field>
          <Field label="发件人名称">
            <input
              className="input h-9"
              value={config.mail_from_name}
              onChange={(e) => setConfig({ ...config, mail_from_name: e.target.value })}
              placeholder={config.site_name}
            />
          </Field>
        </div>

        <div className="mt-5 rounded-xl border border-line bg-[#fbfaf7] p-4">
          <h3 className="text-[13px] font-medium">多驱动与失败切换</h3>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
            按顺序尝试，前一个发送失败自动切换下一个。全部失败才会报错。
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {(['smtp', 'mailgun', 'postmark', 'ses'] as const).map((d) => {
              const checked = config.mail_drivers.includes(d);
              return (
                <label key={d} className="flex items-center gap-1.5 text-[12px] text-ink-soft">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        mail_drivers: e.target.checked
                          ? [...config.mail_drivers, d]
                          : config.mail_drivers.filter((x) => x !== d),
                      })
                    }
                    className="accent-[#5b54ff]"
                  />
                  {d.toUpperCase()}
                </label>
              );
            })}
          </div>
          {config.mail_drivers.includes('mailgun') && (
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <input className="input h-9" value={config.mailgun_domain} onChange={(e) => setConfig({ ...config, mailgun_domain: e.target.value })} placeholder="Mailgun 域名" />
              <input className="input h-9" value={config.mailgun_from} onChange={(e) => setConfig({ ...config, mailgun_from: e.target.value })} placeholder="发件地址" />
              <input type="password" className="input h-9" value={config.mailgun_key} onChange={(e) => setConfig({ ...config, mailgun_key: e.target.value })} placeholder="API Key（留空不改）" />
            </div>
          )}
          {config.mail_drivers.includes('postmark') && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <input className="input h-9" value={config.postmark_from} onChange={(e) => setConfig({ ...config, postmark_from: e.target.value })} placeholder="发件地址" />
              <input type="password" className="input h-9" value={config.postmark_key} onChange={(e) => setConfig({ ...config, postmark_key: e.target.value })} placeholder="Server Token（留空不改）" />
            </div>
          )}
          {config.mail_drivers.includes('ses') && (
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <input className="input h-9" value={config.ses_region} onChange={(e) => setConfig({ ...config, ses_region: e.target.value })} placeholder="区域，如 ap-northeast-1" />
              <input className="input h-9" value={config.ses_from} onChange={(e) => setConfig({ ...config, ses_from: e.target.value })} placeholder="发件地址" />
              <input type="password" className="input h-9" value={config.ses_key} onChange={(e) => setConfig({ ...config, ses_key: e.target.value })} placeholder="Access Key" />
              <input type="password" className="input h-9" value={config.ses_secret} onChange={(e) => setConfig({ ...config, ses_secret: e.target.value })} placeholder="Secret（留空不改）" />
            </div>
          )}
        </div>

        <div className="mt-3">
          <Toggle
            checked={config.smtp_secure}
            onChange={(v) => setConfig({ ...config, smtp_secure: v })}
            label="使用 SSL/TLS"
            description="465 端口一般开启；587 端口通常是 STARTTLS，关闭此项"
          />
          <Toggle
            checked={config.email_verify}
            onChange={(v) => setConfig({ ...config, email_verify: v })}
            label="注册需要邮箱验证码"
            description="开启后新用户必须先收到验证码才能完成注册"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line-soft bg-[#fbfaf7] px-3 py-2.5">
          <span className="text-[11.5px] text-muted">先保存配置，再发一封测试邮件确认可用</span>
          <input
            value={testTo}
            onChange={(e) => setTestTo(e.target.value)}
            placeholder="收件邮箱，留空发给自己"
            className="ml-auto h-8 w-[190px] rounded-lg border border-line bg-surface px-2.5 text-[12px] outline-none focus:border-accent/50"
          />
          <button
            type="button"
            onClick={() => void sendTest()}
            disabled={testing}
            className="btn-outline h-8 px-3 text-[11.5px] disabled:opacity-50"
          >
            {testing ? '发送中…' : '发送测试'}
          </button>
        </div>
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
              <Field label="X 轴偏移（像素，可为负）">
                <input
                  type="number"
                  min={-500}
                  max={500}
                  value={config.watermark.offsetX}
                  onChange={(e) => setWm({ offsetX: Number(e.target.value) || 0 })}
                  className="input"
                />
              </Field>
              <Field label="Y 轴偏移（像素，可为负）">
                <input
                  type="number"
                  min={-500}
                  max={500}
                  value={config.watermark.offsetY}
                  onChange={(e) => setWm({ offsetY: Number(e.target.value) || 0 })}
                  className="input"
                />
              </Field>
              <Field label={`旋转角度（${config.watermark.rotate}°）`}>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={config.watermark.rotate}
                  onChange={(e) => setWm({ rotate: Number(e.target.value) || 0 })}
                  className="w-full accent-[#5b54ff]"
                />
              </Field>
              {config.watermark.position === 'tile' && (
                <Field label={`平铺间距倍率（${config.watermark.tileGap}×）`}>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.1}
                    value={config.watermark.tileGap}
                    onChange={(e) => setWm({ tileGap: Number(e.target.value) || 1 })}
                    className="w-full accent-[#5b54ff]"
                  />
                </Field>
              )}
            </div>
          </div>
        )}
      </Section>

      <Section
        title="备份与恢复"
        description="导出包含用户、图片记录、相册、角色组、存储配置与站点设置的 zip。换服务器时导入即可，图片文件请自行同步 storage 目录或由对象存储做版本备份。"
      >
        <div className="flex flex-wrap items-center gap-2">
          <a href="/api/v2/admin/backup" download className="btn-outline h-9 px-3.5 text-[12.5px]">
            导出数据
          </a>
          <a href="/api/v2/admin/backup?files=1" download className="btn-outline h-9 px-3.5 text-[12.5px]">
            导出数据 + 本地文件
          </a>
          <label className="btn-ghost h-9 cursor-pointer px-3.5 text-[12.5px]">
            导入备份
            <input
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void restore(f);
              }}
            />
          </label>
          {restoring && <span className="text-[12px] text-muted">正在恢复…</span>}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          导入会<strong className="font-medium text-[#a33]">覆盖现有全部数据</strong>，建议先导出一份对比。恢复后当前登录状态可能失效，需要重新登录。
        </p>
      </Section>

      <div className="sticky bottom-4 flex justify-end">
        <button onClick={() => void save()} disabled={busy} className="btn-primary shadow-lg">
          {busy ? '保存中…' : '保存设置'}
        </button>
      </div>
    </div>
  );
}

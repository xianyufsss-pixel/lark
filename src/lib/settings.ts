import { db } from './db';
import { settings } from './db/schema';

export type AntiHotlink = {
  enabled: boolean;
  /** 允许 Referer 为空（浏览器直接打开、App 内访问） */
  allowEmpty: boolean;
  /** 允许的来源域名，支持 *.example.com */
  domains: string[];
};

export type WatermarkPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'
  | 'tile';

export type WatermarkConfig = {
  enabled: boolean;
  type: 'text' | 'image';
  text: string;
  /** 水印图片在存储中的路径 */
  image: string;
  position: WatermarkPosition;
  /** 不透明度，0-100 */
  opacity: number;
  /** 文字字号相对图片宽度的百分比，或图片水印相对宽度的百分比 */
  scale: number;
  margin: number;
  color: string;
  /** X/Y 轴偏移量（像素），在 margin 基础上叠加，可为负 */
  offsetX: number;
  offsetY: number;
  /** 水印旋转角度（度，顺时针） */
  rotate: number;
  /** 平铺间距倍率（1 = 紧密） */
  tileGap: number;
};

export type NoticeConfig = {
  enabled: boolean;
  text: string;
  level: 'info' | 'warn' | 'success';
  link: string;
  linkText: string;
};

export type ThemePack = 'default' | 'classic' | 'midnight' | 'sakura' | 'forest' | 'ocean' | 'mono' | 'sunset';

/** 可替换的完整配色方案：任一字段留空则该项沿用主题包默认值 */
export type ThemePalette = {
  canvas: string;
  surface: string;
  ink: string;
  inkSoft: string;
  muted: string;
  line: string;
  accent: string;
  danger: string;
  /** 全局圆角基准，如 12px */
  radius: string;
  /** 正文字体栈 */
  font: string;
};

export type Appearance = {
  /** 站点 logo 图片地址，留空用内置图标 */
  logoUrl: string;
  /** 浏览器标签页图标 */
  faviconUrl: string;
  /** 主题色，影响按钮与强调元素（旧字段，兼容；优先取 palette.accent） */
  accent: string;
  /** 完整可替换配色（管理员自定义主题），留空沿用主题包 */
  palette: ThemePalette;
  /** 页脚备案号 */
  icp: string;
  /** 页脚友情链接 */
  footerLinks: { label: string; url: string }[];
  /** 追加到全站的 CSS，谨慎使用 */
  customCss: string;
};

export type SiteConfig = {
  siteName: string;
  siteDescription: string;
  allowRegister: boolean;
  defaultRoleGroupId: number;
  guestUpload: boolean;
  exploreEnabled: boolean;
  homeShowcase: boolean;
  antiHotlink: AntiHotlink;
  watermark: WatermarkConfig;
  notice: NoticeConfig;
  appearance: Appearance;
  themePack: ThemePack;
};

export const DEFAULT_ANTI_HOTLINK: AntiHotlink = { enabled: false, allowEmpty: true, domains: [] };

export const DEFAULT_NOTICE: NoticeConfig = {
  enabled: false,
  text: '',
  level: 'info',
  link: '',
  linkText: '',
};

export const DEFAULT_PALETTE: ThemePalette = {
  canvas: '', surface: '', ink: '', inkSoft: '', muted: '', line: '',
  accent: '', danger: '', radius: '', font: '',
};

export const DEFAULT_APPEARANCE: Appearance = {
  logoUrl: '',
  faviconUrl: '',
  accent: '',
  palette: DEFAULT_PALETTE,
  icp: '',
  footerLinks: [],
  customCss: '',
};

export const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  type: 'text',
  text: '',
  image: '',
  position: 'bottom-right',
  opacity: 55,
  scale: 4,
  margin: 24,
  color: '#ffffff',
  offsetX: 0,
  offsetY: 0,
  rotate: 0,
  tileGap: 1,
};

const DEFAULTS: Record<string, string> = {
  site_name: '云雀 Lark',
  site_description: '把图片握在自己手里',
  allow_register: '1',
  default_role_group: '1',
  guest_upload: '0',
  guest_captcha: '0',
  guest_gallery: '1',
  guest_group_id: '0',
  email_verify: '0',
  smtp_host: '',
  smtp_port: '465',
  smtp_user: '',
  smtp_pass: '',
  smtp_secure: '1',
  mail_from: '',
  mail_from_name: '',
  cdn_domain: '',
  link_params: '',
  /* 前台主题包 */
  theme_pack: 'default',
  /* 注册策略 */
  single_user_mode: '0',
  invite_enabled: '0',
  email_domain_blacklist: '',
  oauth_github_id: '',
  oauth_github_secret: '',
  oauth_github_enabled: '0',
  oauth_qq_id: '',
  oauth_qq_secret: '',
  oauth_qq_enabled: '0',
  oauth_oidc_id: '',
  oauth_oidc_secret: '',
  oauth_oidc_issuer: '',
  oauth_oidc_enabled: '0',
  sms_driver: 'demo',
  sms_enabled: '0',
  /* AI 鉴黄（内容安全） */
  moderation_driver: 'none',
  /** 审核时机：async=异步送审不阻断；sync=同步命中 block 直接 HTTP 拒绝；strict=sync + review 也拒绝 */
  moderation_mode: 'async',
  moderation_review_score: '60',
  moderation_block_score: '85',
  moderation_aliyun_key: '',
  moderation_aliyun_secret: '',
  moderation_aliyun_region: 'cn-shanghai',
  moderation_tencent_id: '',
  moderation_tencent_key: '',
  sms_aliyun_ak: '',
  sms_aliyun_sk: '',
  sms_tencent_sid: '',
  sms_tencent_key: '',
  mail_drivers: '["smtp"]',
  mailgun_domain: '',
  mailgun_key: '',
  mailgun_from: '',
  postmark_key: '',
  postmark_from: '',
  ses_region: '',
  ses_key: '',
  ses_secret: '',
  recycle_days: '7',
  quota_warn_percent: '85',
  ses_from: '',
  explore_enabled: '1',
  home_showcase: '1',
  anti_hotlink: JSON.stringify(DEFAULT_ANTI_HOTLINK),
  watermark: JSON.stringify(DEFAULT_WATERMARK),
  site_notice: JSON.stringify(DEFAULT_NOTICE),
  appearance: JSON.stringify(DEFAULT_APPEARANCE),
};

let cache: { at: number; map: Record<string, string> } | null = null;
const CACHE_TTL = 5_000;

export function invalidateSettings() {
  cache = null;
}

export async function getAllSettings(): Promise<Record<string, string>> {
  if (cache && Date.now() - cache.at < CACHE_TTL) return cache.map;

  const rows = await db.select().from(settings);
  const map = { ...DEFAULTS };
  for (const row of rows) map[row.key] = row.value;
  cache = { at: Date.now(), map };
  return map;
}

export async function getSetting(key: string, fallback = ''): Promise<string> {
  const map = await getAllSettings();
  return map[key] ?? fallback;
}

export async function setSettings(patch: Record<string, string>) {
  for (const [key, value] of Object.entries(patch)) {
    await db
      .insert(settings)
      .values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
      .run();
  }
  invalidateSettings();
}

function parseJSON<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed } as T;
  } catch {
    return fallback;
  }
}

export async function getSiteConfig(): Promise<SiteConfig> {
  const map = await getAllSettings();
  return {
    siteName: map.site_name || '云雀 Lark',
    siteDescription: map.site_description || '',
    allowRegister: map.allow_register === '1',
    defaultRoleGroupId: Number(map.default_role_group) || 1,
    guestUpload: map.guest_upload === '1',
    exploreEnabled: map.explore_enabled !== '0',
    homeShowcase: map.home_showcase !== '0',
    antiHotlink: parseJSON(map.anti_hotlink, DEFAULT_ANTI_HOTLINK),
    watermark: parseJSON(map.watermark, DEFAULT_WATERMARK),
    notice: parseJSON(map.site_notice, DEFAULT_NOTICE),
    appearance: parseJSON(map.appearance, DEFAULT_APPEARANCE),
    themePack: (map.theme_pack as SiteConfig['themePack']) || 'default',
  };
}

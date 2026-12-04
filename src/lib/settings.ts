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
};

export type NoticeConfig = {
  enabled: boolean;
  text: string;
  level: 'info' | 'warn' | 'success';
  link: string;
  linkText: string;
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
};

export const DEFAULT_ANTI_HOTLINK: AntiHotlink = { enabled: false, allowEmpty: true, domains: [] };

export const DEFAULT_NOTICE: NoticeConfig = {
  enabled: false,
  text: '',
  level: 'info',
  link: '',
  linkText: '',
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
  explore_enabled: '1',
  home_showcase: '1',
  anti_hotlink: JSON.stringify(DEFAULT_ANTI_HOTLINK),
  watermark: JSON.stringify(DEFAULT_WATERMARK),
  site_notice: JSON.stringify(DEFAULT_NOTICE),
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
  };
}

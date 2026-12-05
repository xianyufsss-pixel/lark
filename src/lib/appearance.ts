/** 把 #rrggbb 拆成三元组 */
function hexToRgb(hex: string) {
  const v = hex.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)] as const;
}

function rgbToHex(r: number, g: number, b: number) {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[r, g, b].map((n) => clamp(n).toString(16).padStart(2, '0')).join('')}`;
}

/** 向黑色靠拢，用于 hover 态 */
function darken(hex: string, ratio: number) {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r * (1 - ratio), g * (1 - ratio), b * (1 - ratio));
}

/** 向白色靠拢，用于浅色背景 */
function lighten(hex: string, ratio: number) {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r + (255 - r) * ratio, g + (255 - g) * ratio, b + (255 - b) * ratio);
}

export type ThemePaletteInput = {
  canvas?: string;
  surface?: string;
  ink?: string;
  inkSoft?: string;
  muted?: string;
  line?: string;
  accent?: string;
  danger?: string;
  radius?: string;
  font?: string;
};

export type AppearanceInput = {
  logoUrl?: string;
  faviconUrl?: string;
  accent?: string;
  palette?: ThemePaletteInput;
  icp?: string;
  customCss?: string;
  footerLinks?: { label: string; url: string }[];
};

const isHex = (v?: string): v is string => !!v && /^#[0-9a-fA-F]{6}$/.test(v);

/**
 * 生成注入到 <head> 的样式。
 * 只覆盖 CSS 变量，Tailwind 的 bg-accent / text-accent 会自动跟着变。
 */
export function appearanceCss(a: AppearanceInput | undefined) {
  if (!a) return '';
  const parts: string[] = [];

  // 旧的单 accent 字段（兼容老数据）
  if (a.accent && isHex(a.accent)) {
    parts.push(
      `:root{--color-accent:${a.accent};--color-accent-hover:${darken(a.accent, 0.12)};--color-accent-soft:${lighten(a.accent, 0.92)};}`,
    );
  }

  // 完整可替换配色：逐项生成 CSS 变量，未填的字段沿用主题包默认值
  const p = a.palette;
  if (p) {
    const vars: string[] = [];
    if (isHex(p.canvas)) vars.push(`--color-canvas:${p.canvas}`);
    if (isHex(p.surface)) vars.push(`--color-surface:${p.surface}`);
    if (isHex(p.ink)) vars.push(`--color-ink:${p.ink}`);
    if (isHex(p.inkSoft)) vars.push(`--color-ink-soft:${p.inkSoft}`);
    if (isHex(p.muted)) vars.push(`--color-muted:${p.muted}`);
    if (isHex(p.line)) vars.push(`--color-line:${p.line}`);
    if (isHex(p.accent)) {
      vars.push(`--color-accent:${p.accent}`, `--color-accent-hover:${darken(p.accent, 0.12)}`, `--color-accent-soft:${lighten(p.accent, 0.92)}`);
    }
    if (isHex(p.danger)) vars.push(`--color-danger:${p.danger}`, `--color-danger-soft:${lighten(p.danger, 0.9)}`);
    if (p.radius && /^\d{1,3}px$/.test(p.radius.trim())) {
      vars.push(`--radius-xl2:${p.radius.trim()}`, `--lark-radius:${p.radius.trim()}`);
    }
    if (p.font && p.font.trim().length <= 300) vars.push(`--font-sans:${p.font.trim()}`);
    if (vars.length) parts.push(`html{${vars.join(';')}}`);
  }

  // 自定义 logo：把内置 SVG 换成图片，保持各处的尺寸类不变
  if (a.logoUrl) {
    const url = a.logoUrl.replace(/"/g, '\\"');
    parts.push(
      `[data-lark-logo]{background-image:url("${url}");background-size:cover;background-position:center;background-repeat:no-repeat;}` +
        `[data-lark-logo] svg{opacity:0;}`,
    );
  }

  if (a.customCss) parts.push(a.customCss);

  return parts.join('\n');
}

/** 侧边栏与页头共用的 logo 地址 */
export function logoUrlOf(a: AppearanceInput | undefined) {
  return a?.logoUrl || '';
}

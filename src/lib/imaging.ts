import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { VARIANT_DIR } from './config';
import type { ImageRow } from './db/schema';

export const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
};

/** 只接受位图；SVG 一律拒绝（XSS 风险） */
export const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'tiff']);

const MAX_PIXELS = 100_000_000; // 1 亿像素，防解压炸弹

export type ProbeResult = {
  width: number;
  height: number;
  format: string;
  size: number;
};

export async function probeImage(buf: Buffer): Promise<ProbeResult> {
  let meta;
  try {
    meta = await sharp(buf, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new Error('无法识别的图片格式，请确认文件是有效图片');
  }
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) {
    throw new Error('不支持的图片格式，仅接受 JPG / PNG / GIF / WebP / AVIF');
  }
  if (!meta.width || !meta.height) throw new Error('无法解析图片尺寸');
  if (meta.width * meta.height > MAX_PIXELS) throw new Error('图片像素过大');
  return { width: meta.width, height: meta.height, format: meta.format, size: buf.length };
}

export type TransformSpec = {
  w?: number;
  h?: number;
  fit: 'cover' | 'contain' | 'inside' | 'fill';
  q: number;
  f: 'webp' | 'avif' | 'jpeg' | 'png';
  /** 高斯模糊，0 表示不处理 */
  blur?: number;
  /** 锐化强度，0 表示不处理 */
  sharpen?: number;
  /** 旋转角度 */
  rotate?: 0 | 90 | 180 | 270;
  /** 去色 */
  grayscale?: boolean;
  /** cover 裁剪时的重心 */
  gravity?: 'center' | 'north' | 'south' | 'east' | 'west' | 'northeast' | 'northwest' | 'southeast' | 'southwest';
};

export const PRESETS: Record<string, TransformSpec> = {
  thumb: { w: 480, fit: 'inside', q: 72, f: 'webp' },
  sm: { w: 828, fit: 'inside', q: 78, f: 'webp' },
  md: { w: 1280, fit: 'inside', q: 82, f: 'webp' },
  lg: { w: 1920, fit: 'inside', q: 86, f: 'webp' },
};

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/** 从 URL 查询串解析出变换规格；无参数返回 null 表示原图直出 */
export function parseTransform(sp: URLSearchParams): TransformSpec | null {
  const preset = sp.get('p');
  if (preset && PRESETS[preset]) return PRESETS[preset];

  const rawW = Number(sp.get('w'));
  const rawH = Number(sp.get('h'));
  const hasSize = (Number.isFinite(rawW) && rawW > 0) || (Number.isFinite(rawH) && rawH > 0);
  const hasFormat = sp.has('f');
  const hasEffect =
    sp.has('blur') || sp.has('sharpen') || sp.has('rotate') || sp.has('gray') || sp.has('grayscale');

  if (!hasSize && !hasFormat && !hasEffect) return null;

  const fitRaw = sp.get('fit') || 'inside';
  const fit = (['cover', 'contain', 'inside', 'fill'] as const).includes(fitRaw as never)
    ? (fitRaw as TransformSpec['fit'])
    : 'inside';

  const fRaw = (sp.get('f') || 'webp').toLowerCase();
  const f = (['webp', 'avif', 'jpeg', 'png'] as const).includes(fRaw as never)
    ? (fRaw as TransformSpec['f'])
    : 'webp';

  const gravityRaw = (sp.get('gravity') || 'center').toLowerCase();
  const gravity = (
    ['center', 'north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest'] as const
  ).includes(gravityRaw as never)
    ? (gravityRaw as TransformSpec['gravity'])
    : 'center';

  const rotateRaw = Number(sp.get('rotate')) || 0;
  const rotate = ([0, 90, 180, 270] as const).includes(rotateRaw as never)
    ? (rotateRaw as TransformSpec['rotate'])
    : 0;

  return {
    w: Number.isFinite(rawW) && rawW > 0 ? clamp(Math.round(rawW), 16, 4096) : undefined,
    h: Number.isFinite(rawH) && rawH > 0 ? clamp(Math.round(rawH), 16, 4096) : undefined,
    fit,
    q: clamp(Number(sp.get('q')) || 82, 40, 100),
    f,
    blur: sp.has('blur') ? clamp(Number(sp.get('blur')) || 1, 0.3, 50) : undefined,
    sharpen: sp.has('sharpen') ? clamp(Number(sp.get('sharpen')) || 1, 0.5, 10) : undefined,
    rotate,
    grayscale: sp.get('gray') === '1' || sp.get('grayscale') === '1',
    gravity,
  };
}

export function specKey(spec: TransformSpec) {
  return crypto
    .createHash('sha1')
    .update(
      [
        `${spec.w ?? ''}x${spec.h ?? ''}`,
        spec.fit,
        `q${spec.q}`,
        spec.f,
        spec.blur ?? '',
        spec.sharpen ?? '',
        spec.rotate ?? 0,
        spec.grayscale ? 'gray' : '',
        spec.gravity ?? '',
      ].join('|'),
    )
    .digest('hex')
    .slice(0, 16);
}

function variantPath(imageId: number, key: string, ext: string) {
  return path.join(VARIANT_DIR, String(imageId), `${key}.${ext}`);
}

/**
 * 生成（或命中缓存）一个变体。
 * 变体落盘在 data/variants 下，CDN 可直接缓存，无需主动刷新。
 */
export async function renderVariant(image: ImageRow, original: Buffer, spec: TransformSpec) {
  const key = specKey(spec);
  const file = variantPath(image.id, key, spec.f);

  if (fs.existsSync(file)) {
    return { buffer: await fsp.readFile(file), contentType: MIME_BY_EXT[spec.f], cache: 'HIT' as const };
  }

  let pipeline = sharp(original, { limitInputPixels: MAX_PIXELS }).rotate();
  if (spec.rotate) pipeline = pipeline.rotate(spec.rotate);
  pipeline = pipeline.resize({
    width: spec.w,
    height: spec.h,
    fit: spec.fit,
    position: spec.gravity ?? 'center',
    withoutEnlargement: true,
  });
  if (spec.blur) pipeline = pipeline.blur(spec.blur);
  if (spec.sharpen) pipeline = pipeline.sharpen({ sigma: spec.sharpen });
  if (spec.grayscale) pipeline = pipeline.grayscale();

  const buffer = await pipeline
    .toFormat(spec.f, { quality: spec.q, effort: spec.f === 'avif' ? 3 : 4 })
    .toBuffer();

  await fsp.mkdir(path.dirname(file), { recursive: true });
  // 先写临时文件再 rename，避免并发读到半截文件
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, buffer);
  await fsp.rename(tmp, file);

  return { buffer, contentType: MIME_BY_EXT[spec.f], cache: 'MISS' as const };
}

export function cacheControlFor(hasTransform: boolean) {
  return hasTransform
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=604800, stale-while-revalidate=86400';
}

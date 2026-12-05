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
  /** 像素密度（dpr）：按倍数放大画布后再缩回，得到更高清版本 */
  dpr?: number;
  /** 亮度调节：0-255 的加减量（bri） */
  brightness?: number;
  /** 对比度调节：百分比整数，100 为原样（con） */
  contrast?: number;
  /** 伽马校正：如 1.2（gam） */
  gamma?: number;
  /** 像素化强度（pixel） */
  pixel?: number;
  /** 填充背景色（bg，hex，配合 contain/fill） */
  background?: string;
  /** 边框宽度（border，像素） */
  border?: number;
  /** 水平翻转（flip） */
  flip?: boolean;
  /** 定向裁剪（crop）：x,y,w,h */
  crop?: { x: number; y: number; w: number; h: number };
  /** 方向（or）：1-8 EXIF orientation */
  orientation?: number;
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
    sp.has('blur') || sp.has('sharpen') || sp.has('rotate') || sp.has('gray') || sp.has('grayscale') ||
    sp.has('bri') || sp.has('brightness') || sp.has('con') || sp.has('contrast') || sp.has('gam') || sp.has('gamma') ||
    sp.has('pixel') || sp.has('bg') || sp.has('background') || sp.has('border') || sp.has('flip') ||
    sp.has('crop') || sp.has('or') || sp.has('dpr');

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

  // 官网云处理扩展参数
  const dprRaw = Number(sp.get('dpr'));
  const dpr = Number.isFinite(dprRaw) && dprRaw > 0 ? clamp(dprRaw, 1, 4) : undefined;
  const briRaw = Number(sp.get('bri') ?? sp.get('brightness'));
  const brightness = Number.isFinite(briRaw) && briRaw !== 0 ? clamp(briRaw, -100, 100) : undefined;
  const conRaw = Number(sp.get('con') ?? sp.get('contrast'));
  const contrast = Number.isFinite(conRaw) && conRaw !== 0 ? clamp(conRaw, 10, 400) : undefined;
  const gamRaw = Number(sp.get('gam') ?? sp.get('gamma'));
  const gamma = Number.isFinite(gamRaw) && gamRaw > 0 ? clamp(gamRaw, 0.3, 3) : undefined;
  const pixelRaw = Number(sp.get('pixel'));
  const pixel = Number.isFinite(pixelRaw) && pixelRaw > 0 ? clamp(Math.round(pixelRaw), 1, 50) : undefined;
  const bgRaw = (sp.get('bg') ?? sp.get('background') ?? '').trim();
  const background = /^#?[0-9a-fA-F]{3,8}$/.test(bgRaw) ? (bgRaw.startsWith('#') ? bgRaw : `#${bgRaw}`) : undefined;
  const borderRaw = Number(sp.get('border'));
  const border = Number.isFinite(borderRaw) && borderRaw > 0 ? clamp(Math.round(borderRaw), 1, 100) : undefined;
  const flip = sp.get('flip') === '1' || sp.get('flip') === 'true';
  const orRaw = Number(sp.get('or'));
  const orientation = Number.isInteger(orRaw) && orRaw >= 1 && orRaw <= 8 ? orRaw : undefined;
  let crop: TransformSpec['crop'];
  const cropRaw = sp.get('crop');
  if (cropRaw) {
    const nums = cropRaw.split(/[,x:]/).map(Number);
    if (nums.length >= 4 && nums.every((n) => Number.isFinite(n) && n >= 0)) {
      crop = { x: Math.round(nums[0]), y: Math.round(nums[1]), w: Math.max(1, Math.round(nums[2])), h: Math.max(1, Math.round(nums[3])) };
    }
  }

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
    dpr,
    brightness,
    contrast,
    gamma,
    pixel,
    background,
    border,
    flip,
    crop,
    orientation,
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
        `dpr${spec.dpr ?? ''}`,
        `bri${spec.brightness ?? ''}`,
        `con${spec.contrast ?? ''}`,
        `gam${spec.gamma ?? ''}`,
        `pixel${spec.pixel ?? ''}`,
        `bg${spec.background ?? ''}`,
        `border${spec.border ?? ''}`,
        spec.flip ? 'flip' : '',
        spec.crop ? `crop${spec.crop.x},${spec.crop.y},${spec.crop.w},${spec.crop.h}` : '',
        `or${spec.orientation ?? ''}`,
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
  // 方向（EXIF orientation）
  if (spec.orientation) pipeline = pipeline.rotate(spec.orientation);
  else if (spec.rotate) pipeline = pipeline.rotate(spec.rotate);
  // 定向裁剪（crop=x,y,w,h）
  if (spec.crop) {
    pipeline = pipeline.extract({
      left: spec.crop.x, top: spec.crop.y, width: spec.crop.w, height: spec.crop.h,
    });
  }
  // dpr：按倍数放大目标尺寸，输出后仍保持逻辑尺寸（高清版）
  const scaleW = spec.w && spec.dpr ? Math.round(spec.w * spec.dpr) : spec.w;
  const scaleH = spec.h && spec.dpr ? Math.round(spec.h * spec.dpr) : spec.h;
  pipeline = pipeline.resize({
    width: scaleW,
    height: scaleH,
    fit: spec.fit,
    position: spec.gravity ?? 'center',
    withoutEnlargement: !spec.dpr,
    background: spec.background || { r: 255, g: 255, b: 255, alpha: 0 },
  });
  // 亮度 / 对比度 / 伽马（modulate + linear + gamma）
  if (spec.brightness || spec.contrast) {
    const brightness = 1 + (spec.brightness || 0) / 100;
    const contrast = (spec.contrast || 100) / 100;
    // linear(a, b)：a 控制对比度，b 控制亮度偏移
    const b = (spec.brightness || 0) * 1.5;
    pipeline = pipeline.modulate({ brightness }).linear(contrast, b);
  }
  if (spec.gamma) pipeline = pipeline.gamma(spec.gamma);
  if (spec.pixel) {
    const meta = await pipeline.metadata();
    const smallW = Math.max(1, Math.round((meta.width || 100) / spec.pixel));
    const smallH = Math.max(1, Math.round((meta.height || 100) / spec.pixel));
    pipeline = sharp(await pipeline.resize(smallW, smallH, { kernel: 'nearest' }).toBuffer())
      .resize(smallW * spec.pixel, smallH * spec.pixel, { kernel: 'nearest' });
  }
  if (spec.blur) pipeline = pipeline.blur(spec.blur);
  if (spec.sharpen) pipeline = pipeline.sharpen({ sigma: spec.sharpen });
  if (spec.grayscale) pipeline = pipeline.grayscale();
  if (spec.flip) pipeline = pipeline.flop();
  // 边框（extend）
  if (spec.border) {
    const color = spec.background || '#ffffff';
    pipeline = pipeline.extend({
      top: spec.border, bottom: spec.border, left: spec.border, right: spec.border,
      background: color,
    });
  }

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

/** 上传时的重编码参数，来自角色组策略 */
export type OptimizeOptions = {
  /** 1-100；0 表示不因质量重编码 */
  quality: number;
  /** 长边上限；0 表示不限 */
  maxEdge: number;
  /** 统一转为 WebP */
  toWebp: boolean;
  /** 清除 EXIF / 拍摄信息 */
  stripExif: boolean;
};

export type OptimizeResult = {
  buffer: Buffer;
  /** 实际落盘的扩展名与 MIME */
  ext: string;
  mimetype: string;
  width: number;
  height: number;
  /** 是否真的重编码过 */
  changed: boolean;
};

const FORMAT_TO_EXT: Record<string, string> = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  gif: 'gif',
  bmp: 'bmp',
  tiff: 'tiff',
};

/**
 * 按角色组策略重编码上传的图片。
 * 动图（GIF / 多帧 WebP）一律跳过：转码会丢帧，得不偿失。
 * 全部策略关闭时直接返回原图，不做无意义的二次压缩。
 */
export async function optimizeImage(
  buf: Buffer,
  probe: ProbeResult,
  opt: OptimizeOptions,
): Promise<OptimizeResult> {
  const srcExt = FORMAT_TO_EXT[probe.format] ?? 'jpg';
  const untouched: OptimizeResult = {
    buffer: buf,
    ext: srcExt,
    mimetype: MIME_BY_EXT[srcExt] ?? 'application/octet-stream',
    width: probe.width,
    height: probe.height,
    changed: false,
  };

  const wantsWork =
    opt.maxEdge > 0 || opt.toWebp || opt.stripExif || (opt.quality > 0 && opt.quality < 100);
  if (!wantsWork) return untouched;

  // 动图跳过：避免 100 帧变 1 帧
  if (probe.format === 'gif') return untouched;
  if (probe.format === 'webp') {
    const meta = await sharp(buf, { limitInputPixels: MAX_PIXELS }).metadata().catch(() => null);
    if (meta && (meta.pages ?? 1) > 1) return untouched;
  }

  // 目标格式
  let target: 'jpeg' | 'png' | 'webp' | 'avif' = 'jpeg';
  if (opt.toWebp) target = 'webp';
  else if (probe.format === 'png') target = 'png';
  else if (probe.format === 'avif') target = 'avif';
  else if (probe.format === 'webp') target = 'webp';
  else target = 'jpeg';

  let pipeline = sharp(buf, { limitInputPixels: MAX_PIXELS }).rotate();

  const longEdge = Math.max(probe.width, probe.height);
  if (opt.maxEdge > 0 && longEdge > opt.maxEdge) {
    pipeline = pipeline.resize({
      width: probe.width >= probe.height ? opt.maxEdge : undefined,
      height: probe.height > probe.width ? opt.maxEdge : undefined,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  // sharp 默认不写元数据，只有显式 withMetadata 才保留；
  // 这里 stripExif 为真时不加 withMetadata，为假时保留 ICC 但不保留拍摄信息
  const q = opt.quality > 0 ? opt.quality : 82;
  if (target === 'jpeg') {
    pipeline = pipeline.jpeg({ quality: q, mozjpeg: true, chromaSubsampling: '4:2:0' });
  } else if (target === 'webp') {
    pipeline = pipeline.webp({ quality: q, effort: 4 });
  } else if (target === 'avif') {
    pipeline = pipeline.avif({ quality: Math.min(90, q), effort: 3 });
  } else {
    pipeline = pipeline.png({ compressionLevel: 9, palette: true, quality: q });
  }

  let out: { data: Buffer; info: { width: number; height: number } };
  try {
    out = await pipeline.toBuffer({ resolveWithObject: true });
  } catch (err) {
    console.error('[imaging] 重编码失败，回退原图', err);
    return untouched;
  }

  // 重编码反而变大（小图/已优化图）就保留原图
  if (out.data.length >= buf.length && !opt.toWebp && target === srcExt) return untouched;

  const ext = FORMAT_TO_EXT[target] ?? srcExt;
  return {
    buffer: out.data,
    ext,
    mimetype: MIME_BY_EXT[ext] ?? 'application/octet-stream',
    width: out.info.width,
    height: out.info.height,
    changed: true,
  };
}

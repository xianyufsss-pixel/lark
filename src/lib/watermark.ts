import sharp from 'sharp';
import type { WatermarkConfig } from './settings';

export type WatermarkResult = { buffer: Buffer; width: number; height: number } | null;

const GRAVITY: Record<string, string> = {
  'top-left': 'northwest',
  'top-right': 'northeast',
  'bottom-left': 'southwest',
  'bottom-right': 'southeast',
  center: 'centre',
  tile: 'northwest',
};

function escapeXml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function textOverlay(text: string, width: number, height: number, cfg: WatermarkConfig) {
  const fontSize = Math.max(12, Math.round((width * cfg.scale) / 100));
  const margin = Math.max(0, cfg.margin);
  const pad = Math.round(fontSize * 0.4);
  const opacity = Math.min(100, Math.max(0, cfg.opacity)) / 100;
  const ox = cfg.offsetX || 0;
  const oy = cfg.offsetY || 0;
  const rot = cfg.rotate || 0;

  if (cfg.position === 'tile') {
    // 平铺：带留白的文字块交给 sharp 重复；tileGap 控制间距
    const gap = Math.max(1, cfg.tileGap || 1);
    const boxW = Math.max(160, Math.round(fontSize * (text.length * 0.8 + 2) * gap));
    const boxH = Math.round(fontSize * 3 * gap);
    return {
      input: Buffer.from(
        `<svg width="${boxW}" height="${boxH}" xmlns="http://www.w3.org/2000/svg">
          <text x="${boxW / 2}" y="${boxH / 2}" font-family="Helvetica, Arial, sans-serif" font-size="${fontSize}"
            fill="${cfg.color}" fill-opacity="${opacity}" text-anchor="middle" dominant-baseline="middle"
            transform="rotate(${rot} ${boxW / 2} ${boxH / 2})">${escapeXml(text)}</text>
        </svg>`,
      ),
      tile: true,
      gravity: 'northwest',
    };
  }

  // 非平铺：旋转角度直接写进 SVG transform，避免 sharp overlay 旋转后裁剪偏移
  return {
    input: Buffer.from(
      `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <text x="${cfg.position.endsWith('right') ? width - margin + ox : cfg.position === 'center' ? width / 2 + ox : margin + ox}"
          y="${cfg.position.startsWith('top') ? margin + fontSize + oy : cfg.position === 'center' ? height / 2 + oy : height - margin - pad + oy}"
          font-family="Helvetica, Arial, sans-serif" font-size="${fontSize}" fill="${cfg.color}" fill-opacity="${opacity}"
          text-anchor="${cfg.position.endsWith('right') ? 'end' : cfg.position === 'center' ? 'middle' : 'start'}"
          dominant-baseline="middle"
          transform="rotate(${rot} ${cfg.position.endsWith('right') ? width - margin + ox : cfg.position === 'center' ? width / 2 + ox : margin + ox} ${cfg.position.startsWith('top') ? margin + fontSize + oy : cfg.position === 'center' ? height / 2 + oy : height - margin - pad + oy})">${escapeXml(text)}</text>
      </svg>`,
    ),
    gravity: GRAVITY[cfg.position] || 'southeast',
  };
}

/**
 * 上传时按站点配置加水印。
 * GIF 跳过（合成会丢动画）；任何失败都退回原图，绝不阻断上传。
 */
export async function applyWatermark(
  input: Buffer,
  cfg: WatermarkConfig,
  loadImage: (key: string) => Promise<Buffer>,
  format: string,
): Promise<WatermarkResult> {
  if (!cfg.enabled) return null;
  if (format === 'gif') return null;

  try {
    const meta0 = await sharp(input).metadata();
    const needRotate = (meta0.orientation ?? 1) > 1;
    const normalized = needRotate ? await sharp(input).rotate().toBuffer() : input;
    const meta = needRotate ? await sharp(normalized).metadata() : meta0;
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (!width || !height) return null;

    const overlays: sharp.OverlayOptions[] = [];

    if (cfg.type === 'image' && cfg.image) {
      try {
        const markRaw = await loadImage(cfg.image);
        const markWidth = Math.max(24, Math.round((width * cfg.scale) / 100));
        const gap = Math.max(1, cfg.tileGap || 1);
        let mark = await sharp(markRaw).resize({ width: markWidth, withoutEnlargement: true }).png().toBuffer();
        const rot = cfg.rotate || 0;
        if (rot) mark = await sharp(mark).rotate(rot).png().toBuffer();
        const margin = Math.max(0, cfg.margin);
        const ox = cfg.offsetX || 0;
        const oy = cfg.offsetY || 0;
        const meta = await sharp(mark).metadata();
        const mw = meta.width ?? markWidth;
        const mh = meta.height ?? markWidth;
        overlays.push({
          input: mark,
          gravity: GRAVITY[cfg.position] || 'southeast',
          ...(cfg.position === 'tile' ? { tile: true } : {}),
          ...(cfg.position !== 'tile' && (ox || oy || rot)
            ? {
                left:
                  cfg.position.endsWith('right')
                    ? width - margin - mw + ox
                    : cfg.position === 'center'
                      ? Math.round((width - mw) / 2) + ox
                      : margin + ox,
                top:
                  cfg.position.startsWith('top')
                    ? margin + oy
                    : cfg.position === 'center'
                      ? Math.round((height - mh) / 2) + oy
                      : height - margin - mh + oy,
              }
            : {}),
        });
      } catch {
        /* 水印图丢失时退回文字 */
      }
    }

    if (overlays.length === 0) {
      if (!cfg.text.trim()) return null;
      overlays.push(textOverlay(cfg.text, width, height, cfg) as sharp.OverlayOptions);
    }

    let pipeline = sharp(normalized).composite(overlays);
    if (format === 'jpeg') pipeline = pipeline.jpeg({ quality: 92, chromaSubsampling: '4:4:4' });
    else if (format === 'webp') pipeline = pipeline.webp({ quality: 90 });
    else if (format === 'avif') pipeline = pipeline.avif({ quality: 62 });
    else if (format === 'png') pipeline = pipeline.png({ compressionLevel: 9 });
    else pipeline = pipeline.toFormat(format as keyof sharp.FormatEnum);

    const buffer = await pipeline.toBuffer();
    const outMeta = await sharp(buffer).metadata();
    return { buffer, width: outMeta.width ?? width, height: outMeta.height ?? height };
  } catch (err) {
    console.error('[watermark] 处理失败，改为上传原图', err);
    return null;
  }
}

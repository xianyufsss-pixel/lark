import sharp from 'sharp';

/** dHash：缩放为 9x8 灰度，比较相邻像素，得到 64 位十六进制指纹 */
export async function computeDhash(buf: Buffer): Promise<string> {
  try {
    const { data, info } = await sharp(buf)
      .resize(9, 8, { fit: 'fill' })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let bits = '';
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width - 1; x++) {
        const a = data[y * info.width + x];
        const b = data[y * info.width + x + 1];
        bits += a > b ? '1' : '0';
      }
    }
    // 64 bit -> 16 hex
    let hex = '';
    for (let i = 0; i < bits.length; i += 4) {
      hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    }
    return hex;
  } catch {
    return '';
  }
}

/** 主色调：缩到 1x1 取平均色；同时返回简单的色彩分类标签 */
export async function dominantColor(buf: Buffer): Promise<{ hex: string; tags: string[] }> {
  try {
    const { data } = await sharp(buf).resize(1, 1, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    const [r, g, b] = [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
    const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

    const tags: string[] = [];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const light = (r + g + b) / 3;
    // 明度
    if (light > 210) tags.push('明亮');
    else if (light < 55) tags.push('暗色');
    // 饱和度
    if (max - min > 60) tags.push('鲜艳');
    else if (max - min < 18) tags.push('灰调');
    // 色相
    if (r > g * 1.25 && r > b * 1.25) tags.push('红色');
    else if (g > r * 1.15 && g > b * 1.1) tags.push('绿色');
    else if (b > r * 1.2 && b > g * 1.05) tags.push('蓝色');
    else if (r > 140 && g > 100 && b < 90) tags.push('暖色');
    return { hex, tags };
  } catch {
    return { hex: '', tags: [] };
  }
}

/**
 * 肤色像素占比（本地 NSFW 启发式，零依赖）：缩小到 64x64，
 * 按 YCbCr 肤色经验规则统计。返回 0-1。
 */
export async function skinRatio(buf: Buffer): Promise<number> {
  try {
    const { data, info } = await sharp(buf)
      .resize(64, 64, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let skin = 0;
    const total = info.width * info.height;
    for (let i = 0; i < data.length; i += info.channels) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      // 常见肤色区间：偏暖、R>G>B、亮度和饱和度在一定范围
      if (r > 95 && g > 40 && b > 20 && max - min > 15 && Math.abs(r - g) > 15 && r > g && r > b) {
        skin++;
      }
    }
    return total ? skin / total : 0;
  } catch {
    return 0;
  }
}

/** 汉明距离（dHash 指纹） */
export function hammingDistance(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let v = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (v) {
      dist += v & 1;
      v >>= 1;
    }
  }
  return dist;
}

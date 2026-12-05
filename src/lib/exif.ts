import sharp from 'sharp';

export type ExifInfo = {
  camera?: string;
  lens?: string;
  iso?: number;
  aperture?: string;
  shutter?: string;
  focalLength?: string;
  takenAt?: number;
  lat?: number;
  lng?: number;
};

/** 用 sharp 读取 EXIF（不依赖第三方 exif 库），失败返回空 */
export async function extractExif(buf: Buffer): Promise<ExifInfo> {
  try {
    const meta = await sharp(buf).metadata();
    const exif = meta.exif as Record<string, unknown> | undefined;
    const image = (meta as unknown as Record<string, unknown>).image as Record<string, unknown> | undefined;
    if (!exif && !image) return {};

    const result: ExifInfo = {};
    const g = (obj: Record<string, unknown> | undefined, ...keys: string[]) => {
      if (!obj) return undefined;
      for (const k of keys) if (obj[k] !== undefined && obj[k] !== null) return obj[k];
      return undefined;
    };
    const make = String(g(exif, 'Make') ?? '');
    const model = String(g(exif, 'Model') ?? '');
    if (make || model) result.camera = `${make} ${model}`.trim();
    result.lens = String(g(exif, 'LensModel') ?? '') || undefined;
    const iso = Number(g(exif, 'ISO', 'ISOSpeedRatings'));
    if (Number.isFinite(iso) && iso > 0) result.iso = iso;
    const fnum = Number(g(exif, 'FNumber'));
    if (Number.isFinite(fnum) && fnum > 0) result.aperture = `f/${fnum.toFixed(1)}`;
    const exposure = Number(g(exif, 'ExposureTime'));
    if (Number.isFinite(exposure) && exposure > 0) {
      result.shutter = exposure < 1 ? `1/${Math.round(1 / exposure)}s` : `${exposure.toFixed(1)}s`;
    }
    const focal = Number(g(exif, 'FocalLength'));
    if (Number.isFinite(focal) && focal > 0) result.focalLength = `${Math.round(focal)}mm`;

    const dt = g(exif, 'DateTimeOriginal');
    if (dt) {
      const parsed = Date.parse(String(dt).replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
      if (Number.isFinite(parsed)) result.takenAt = parsed;
    }

    // GPS：sharp 的 exif 里通常是 gps-latitude / gps-longitude（度分秒字符串）或 image 里的 GPS*
    const latRaw = g(exif as Record<string, unknown>, 'GPSLatitude', '-GPSLatitude') ?? g(image, 'GPSLatitude');
    const lngRaw = g(exif as Record<string, unknown>, 'GPSLongitude', '-GPSLongitude') ?? g(image, 'GPSLongitude');
    const latRef = g(exif as Record<string, unknown>, 'GPSLatitudeRef') ?? g(image, 'GPSLatitudeRef');
    const lngRef = g(exif as Record<string, unknown>, 'GPSLongitudeRef') ?? g(image, 'GPSLongitudeRef');
    const dmsToDeg = (v: unknown): number | undefined => {
      if (typeof v === 'number') return v;
      if (Array.isArray(v)) {
        const [d, m, s] = v.map((x) => Number(x) || 0);
        return d + m / 60 + s / 3600;
      }
      const m = String(v).match(/([\d.]+)[^\d]*([\d.]+)?[^\d]*([\d.]+)?/);
      if (!m) return undefined;
      return Number(m[1]) + Number(m[2] || 0) / 60 + Number(m[3] || 0) / 3600;
    };
    const lat = dmsToDeg(latRaw);
    const lng = dmsToDeg(lngRaw);
    if (lat !== undefined && lng !== undefined) {
      result.lat = String(latRef).toUpperCase() === 'S' ? -lat : lat;
      result.lng = String(lngRef).toUpperCase() === 'W' ? -lng : lng;
    }
    return result;
  } catch {
    return {};
  }
}

export function hasExif(info: ExifInfo) {
  return Object.keys(info).length > 0;
}

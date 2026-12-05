import { NextRequest } from 'next/server';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 地图模式：返回带 GPS 的图片（exif JSON 含 lat/lng） */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const scope = req.nextUrl.searchParams.get('scope');
  const where = scope === 'all' && auth.user.isAdmin
    ? and(isNull(images.deletedAt), sql`${images.exif} like '%lat%'`)
    : and(eq(images.userId, auth.user.id), isNull(images.deletedAt), isNotNull(images.exif), sql`${images.exif} like '%lat%'`);

  const rows = await db
    .select({ id: images.id, filename: images.filename, pathname: images.pathname, exif: images.exif })
    .from(images)
    .where(where)
    .limit(500);

  const points = rows
    .map((r) => {
      try {
        const e = JSON.parse(r.exif) as { lat?: number; lng?: number; takenAt?: number; camera?: string };
        if (typeof e.lat !== 'number' || typeof e.lng !== 'number') return null;
        return {
          id: r.id,
          filename: r.filename,
          lat: e.lat,
          lng: e.lng,
          url: `/i/${r.pathname}?p=thumb`,
          taken_at: e.takenAt ?? null,
          camera: e.camera ?? null,
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  return apiOk({ data: points });
}

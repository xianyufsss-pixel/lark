import { NextRequest } from 'next/server';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { apiError, apiOk, clientIp } from '@/lib/utils';
import { createReport } from '@/lib/social';
import { countRecent, logAction } from '@/lib/audit';

export const runtime = 'nodejs';

const REASONS = ['copyright', 'porn', 'violence', 'spam', 'other'];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const imageId = Number(id);
  if (!Number.isFinite(imageId)) return apiError('图片不存在', 404);

  const body = (await req.json().catch(() => ({}))) as { reason?: string; detail?: string };
  const reason = REASONS.includes(String(body.reason)) ? String(body.reason) : '';
  if (!reason) return apiError('请选择举报原因', 422);

  const ip = clientIp(req);
  if (countRecent('report.create', ip, Date.now() - 3600_000) >= 10) {
    return apiError('举报过于频繁，请稍后再试', 429);
  }

  const [photo] = await db
    .select({ id: images.id })
    .from(images)
    .where(and(eq(images.id, imageId), isNull(images.deletedAt)))
    .limit(1);
  if (!photo) return apiError('图片不存在', 404);

  createReport({ imageId, reason, detail: String(body.detail ?? ''), ip });
  logAction({ action: 'report.create', target: `image:${imageId} ${reason}`, req });
  return apiOk({ submitted: true });
}

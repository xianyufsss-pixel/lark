import { NextRequest } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { auditLogs, images } from '@/lib/db/schema';
import { getGuestConfig, guestUploadsToday, prepareGuest, verifyChallenge } from '@/lib/guest';
import { hit } from '@/lib/limits';
import { apiError, apiOk, clientIp, requestOrigin } from '@/lib/utils';
import { serializeImage } from '@/lib/serialize';
import { storeImage } from '@/lib/upload-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const config = await getGuestConfig();
  if (!config.enabled) return apiError('本站未开放游客上传', 403);

  const ip = clientIp(req);
  const { group, user } = await prepareGuest();

  const perMin = group.ratePerMin || 10;
  const rate = hit(`guest-upload:${ip}`, perMin);
  if (!rate.ok) return apiError(`上传过于频繁，请 ${rate.retryAfter} 秒后重试`);

  const dailyLimit = group.ratePerDay || 0;
  const used = await guestUploadsToday(ip);
  if (dailyLimit > 0 && used >= dailyLimit) {
    return apiError(`今日游客上传额度已用完（${dailyLimit} 张），明天再来或登录后上传`);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError('请求体解析失败：请使用 multipart/form-data 且字段名为 file', 422);
  }

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return apiError('缺少有效文件：字段名应为 file', 422);
  }

  if (config.captcha && !verifyChallenge(form.get('captcha_ticket'), form.get('captcha_answer'))) {
    return apiError('验证码不正确或已失效，请刷新后重试');
  }

  const result = await storeImage({
    user,
    group,
    file,
    isPublic: true,
    allowDedupe: false,
    tags: String(form.get('tags') ?? ''),
  });

  if (!result.ok) return apiError(result.message);

  db.insert(auditLogs)
    .values({
      userId: user.id,
      action: 'guest_upload',
      target: `image:${result.image.id}`,
      ip,
      createdAt: Date.now(),
    })
    .run();

  const remaining = dailyLimit > 0 ? Math.max(0, dailyLimit - used - 1) : 0;

  return apiOk(
    {
      ...serializeImage(result.image, result.storage, requestOrigin(req)),
      remaining,
      daily_limit: dailyLimit,
    },
    '上传成功',
  );
}

/** 公开页顶部的额度信息 */
export async function GET(req: NextRequest) {
  const config = await getGuestConfig();
  if (!config.enabled) return apiError('本站未开放游客上传', 403);

  const { group, user } = await prepareGuest();
  const ip = clientIp(req);
  const dailyLimit = group.ratePerDay || 0;
  const remaining = dailyLimit > 0 ? Math.max(0, dailyLimit - (await guestUploadsToday(ip))) : 0;

  let total = 0;
  if (config.gallery) {
    const [row] = await db
      .select({ c: sql<number>`count(*)` })
      .from(images)
      .where(and(eq(images.userId, user.id), eq(images.status, 'active')));
    total = Number(row?.c ?? 0);
  }

  return apiOk({
    captcha: config.captcha,
    gallery: config.gallery,
    daily_limit: dailyLimit,
    remaining,
    max_file_size: group.maxFileSize,
    allowed_ext: group.allowedExt.split(',').map((s) => s.trim()),
    retention_days: group.retentionDays,
    total_uploads: total,
  });
}

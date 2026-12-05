import { NextRequest } from 'next/server';
import { getAuthFromRequest } from '@/lib/auth';
import { db } from '@/lib/db';
import { feedbacks } from '@/lib/db/schema';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as { content?: string; contact?: string };
  const content = String(body.content ?? '').trim();
  if (!content) return apiError('请填写反馈内容', 422);
  const [created] = await db
    .insert(feedbacks)
    .values({
      userId: auth?.user.id ?? null,
      content: content.slice(0, 4000),
      contact: String(body.contact ?? '').trim().slice(0, 200),
      createdAt: Date.now(),
    })
    .returning();
  return apiOk({ id: created.id });
}

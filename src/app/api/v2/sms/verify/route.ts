import { NextRequest } from 'next/server';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { emailTokens } from '@/lib/db/schema';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { phone?: string; code?: string };
  const phone = String(body.phone ?? '').trim();
  const code = String(body.code ?? '').trim();
  if (!/^1\d{10}$/.test(phone) || !code) return apiError('请填写手机号和验证码', 422);

  const [row] = await db
    .select()
    .from(emailTokens)
    .where(
      and(
        eq(emailTokens.email, `sms:${phone}`),
        eq(emailTokens.type, 'sms'),
        isNull(emailTokens.usedAt),
      ),
    )
    .orderBy(desc(emailTokens.createdAt))
    .limit(1);

  if (!row || row.expiresAt < Date.now() || row.code !== code) {
    return apiError('验证码不正确或已过期', 422);
  }
  await db.update(emailTokens).set({ usedAt: Date.now() }).where(eq(emailTokens.id, row.id));
  return apiOk({ verified: true });
}

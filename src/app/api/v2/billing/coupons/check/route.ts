import { NextRequest } from 'next/server';
import { getAuthFromRequest } from '@/lib/auth';
import { checkCoupon } from '@/lib/billing';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const body = (await req.json().catch(() => ({}))) as { code?: string; amount?: number };
  const amount = Math.max(0, Math.round(Number(body.amount) || 0));
  const result = checkCoupon(String(body.code ?? ''), amount);
  if (!result.ok) return apiError(result.message || '优惠券不可用', 422);
  return apiOk({ discount: result.discount });
}

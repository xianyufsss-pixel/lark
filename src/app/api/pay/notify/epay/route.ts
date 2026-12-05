import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { activateOrder } from '@/lib/billing';
import { getPaymentSettings, epayVerifyNotify } from '@/lib/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(params: Record<string, string>): Promise<Response> {
  const map = await getPaymentSettings();
  if (!epayVerifyNotify(map, params)) {
    return new Response('fail', { status: 400 });
  }
  if (!['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(params.trade_status || '')) {
    return new Response('success');
  }
  const [order] = await db.select().from(orders).where(eq(orders.orderNo, params.out_trade_no || '')).limit(1);
  if (!order) return new Response('fail', { status: 400 });
  activateOrder(order.id);
  return new Response('success');
}

export async function GET(req: NextRequest) {
  const params: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => { params[k] = v; });
  return handle(params);
}

export async function POST(req: NextRequest) {
  const params: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => { params[k] = v; });
  const form = await req.formData().catch(() => null);
  if (form) form.forEach((v, k) => { if (typeof v === 'string') params[k] = v; });
  return handle(params);
}

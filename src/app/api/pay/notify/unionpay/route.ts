import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { activateOrder } from '@/lib/billing';
import { getPaymentSettings, unionpayVerifyNotify } from '@/lib/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 银联全渠道后台通知：RSA-SHA1 验签后激活订单 */
async function handle(params: Record<string, string>): Promise<Response> {
  const map = await getPaymentSettings();
  if (!unionpayVerifyNotify(map, params)) return new Response('signature error', { status: 400 });
  // respCode 00 表示支付成功
  if (params.respCode !== '00' || !params.orderId) return new Response('ok');
  const [order] = await db.select().from(orders).where(eq(orders.orderNo, params.orderId)).limit(1);
  if (order) activateOrder(order.id);
  return new Response('ok');
}

export async function POST(req: NextRequest) {
  const params: Record<string, string> = {};
  const form = await req.formData().catch(() => null);
  if (form) form.forEach((v, k) => { if (typeof v === 'string') params[k] = v; });
  if (Object.keys(params).length === 0) {
    req.nextUrl.searchParams.forEach((v, k) => { params[k] = v; });
  }
  return handle(params);
}

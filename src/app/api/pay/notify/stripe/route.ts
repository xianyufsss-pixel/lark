import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { activateOrder } from '@/lib/billing';
import { getPaymentSettings, stripeVerifyWebhook } from '@/lib/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Stripe Webhook：验签 checkout.session.completed 后激活订单 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const sig = req.headers.get('stripe-signature') || '';
  const map = await getPaymentSettings();
  const secret = map.payment_stripe_webhook_secret || '';
  if (!secret || !stripeVerifyWebhook(raw, sig, secret)) {
    return new Response(JSON.stringify({ error: 'invalid signature' }), { status: 400 });
  }

  let event: { type?: string; data?: { object?: { client_reference_id?: string } } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response(JSON.stringify({ error: 'bad payload' }), { status: 400 });
  }
  if (event.type === 'checkout.session.completed') {
    const orderNo = event.data?.object?.client_reference_id || '';
    const [order] = await db.select().from(orders).where(eq(orders.orderNo, orderNo)).limit(1);
    if (order) activateOrder(order.id);
  }
  return new Response(JSON.stringify({ received: true }), { headers: { 'content-type': 'application/json' } });
}

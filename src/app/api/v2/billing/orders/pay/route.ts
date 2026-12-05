import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders, plans } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { activateOrder } from '@/lib/billing';
import { apiError, apiOk, originFromHeaders } from '@/lib/utils';
import {
  getPaymentSettings, driverEnabled, epayPayUrl, alipayPrecreate, stripeCheckout,
  paypalCreateOrder, wechatNativePrecreate, unionpayPayUrl, type PayDriver,
} from '@/lib/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 创建支付：demo 直接激活；易支付返回跳转 URL；支付宝当面付返回二维码；Stripe 返回收银台 URL。
 * 真实支付以异步回调验签为准（见 /api/pay/notify/*）。
 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const body = (await req.json().catch(() => ({}))) as { order_id?: number; driver?: string };
  const orderId = Number(body.order_id);
  if (!orderId) return apiError('缺少订单号', 422);

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, auth.user.id)))
    .limit(1);
  if (!order) return apiError('订单不存在', 404);
  if (order.status === 'paid') return apiOk({ paid: true, order_no: order.orderNo });

  const driver = (String(body.driver || 'demo') || 'demo') as PayDriver;
  if (!['demo', 'epay', 'alipay', 'stripe', 'paypal', 'wechat', 'unionpay'].includes(driver)) {
    return apiError('不支持的支付方式', 422);
  }
  const map = await getPaymentSettings();
  if (driver !== 'demo' && !driverEnabled(driver, map)) {
    return apiError(`支付方式 ${driver} 未配置商户参数`, 422);
  }
  db.update(orders).set({ payDriver: driver }).where(eq(orders.id, orderId)).run();

  if (driver === 'demo') {
    activateOrder(orderId);
    return apiOk({ paid: true, order_no: order.orderNo });
  }

  const [plan] = await db.select().from(plans).where(eq(plans.id, order.planId)).limit(1);
  const title = plan?.name ? `套餐：${plan.name}` : '图床套餐';
  const origin = (originFromHeaders(req.headers) || req.nextUrl.origin).replace(/\/+$/, '');
  const notifyBase = `${origin}/api/pay/notify`;

  if (driver === 'epay') {
    const url = epayPayUrl(map, order.orderNo, order.amount, title, `${notifyBase}/epay`, `${origin}/pricing?paid=${order.orderNo}`);
    return apiOk({ paid: false, type: 'url', url, order_no: order.orderNo });
  }
  if (driver === 'stripe') {
    const r = await stripeCheckout(map, order.orderNo, order.amount, title, `${origin}/pricing?paid=${order.orderNo}`, `${origin}/pricing`);
    if (!r.ok) return apiError(r.message || 'Stripe 下单失败', 502);
    return apiOk({ paid: false, type: 'url', url: r.url, order_no: order.orderNo });
  }
  if (driver === 'paypal') {
    const r = await paypalCreateOrder(
      map, order.orderNo, order.amount, title,
      `${origin}/pricing?paypal=capture&order=${order.orderNo}`,
      `${origin}/pricing?paypal=cancel&order=${order.orderNo}`,
    );
    if (!r.ok) return apiError(r.message || 'PayPal 下单失败', 502);
    // 记录 paypal order id，回调捕获时据此校验
    db.update(orders).set({ payDriver: driver, transactionId: r.id || '' }).where(eq(orders.id, orderId)).run();
    return apiOk({ paid: false, type: 'url', url: r.url, order_no: order.orderNo, paypal_order_id: r.id });
  }
  if (driver === 'wechat') {
    const r = await wechatNativePrecreate(map, order.orderNo, order.amount, title, `${notifyBase}/wechat`);
    if (!r.ok) return apiError(r.message || '微信支付下单失败', 502);
    return apiOk({ paid: false, type: 'qr', qr: r.qr, order_no: order.orderNo });
  }
  if (driver === 'unionpay') {
    const r = await unionpayPayUrl(map, order.orderNo, order.amount, title, `${notifyBase}/unionpay`, `${origin}/pricing?paid=${order.orderNo}`);
    if (!r.ok) return apiError(r.message || '银联下单失败', 502);
    return apiOk({ paid: false, type: 'url', url: r.url, order_no: order.orderNo });
  }
  // alipay 当面付
  const r = await alipayPrecreate(map, order.orderNo, order.amount, title, `${notifyBase}/alipay`);
  if (!r.ok) return apiError(r.message || '支付宝下单失败', 502);
  return apiOk({ paid: false, type: 'qr', qr: r.qr, order_no: order.orderNo });
}

import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { activateOrder } from '@/lib/billing';
import { apiError, apiOk } from '@/lib/utils';
import { getPaymentSettings, paypalCapture } from '@/lib/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * PayPal 用户授权返回后，服务端主动捕获订单。
 * 捕获成功（COMPLETED）才激活套餐，防止前端伪造支付成功。
 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const body = (await req.json().catch(() => ({}))) as { order_id?: number };
  const orderId = Number(body.order_id);
  if (!orderId) return apiError('缺少订单号', 422);

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, auth.user.id)))
    .limit(1);
  if (!order) return apiError('订单不存在', 404);
  if (order.status === 'paid') return apiOk({ paid: true });
  if (order.payDriver !== 'paypal' || !order.transactionId) return apiError('订单不是 PayPal 支付', 422);

  const map = await getPaymentSettings();
  const result = await paypalCapture(map, order.transactionId);
  if (!result.ok) return apiError(result.message || 'PayPal 捕获失败，请稍后重试', 502);

  activateOrder(order.id);
  return apiOk({ paid: true, state: result.state });
}

import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders, plans } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { checkCoupon, newOrderNo } from '@/lib/billing';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, auth.user.id))
    .orderBy(desc(orders.createdAt))
    .limit(50);
  return apiOk({
    data: rows.map((o) => ({
      id: o.id,
      order_no: o.orderNo,
      plan_id: o.planId,
      amount: o.amount,
      status: o.status,
      pay_driver: o.payDriver,
      coupon_code: o.couponCode,
      paid_at: o.paidAt,
      created_at: o.createdAt,
    })),
  });
}

/** 下单：创建待支付订单，返回应付金额 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const body = (await req.json().catch(() => ({}))) as { plan_id?: number; coupon?: string };
  const planId = Number(body.plan_id);
  if (!planId) return apiError('请选择套餐', 422);

  const [plan] = await db.select().from(plans).where(eq(plans.id, planId)).limit(1);
  if (!plan || !plan.enabled) return apiError('套餐不存在或已下架', 404);

  const code = String(body.coupon ?? '').trim().toUpperCase();
  const couponCheck = checkCoupon(code, plan.price);
  if (!couponCheck.ok) return apiError(couponCheck.message || '优惠券不可用', 422);
  const payable = Math.max(0, plan.price - couponCheck.discount);

  const [created] = await db
    .insert(orders)
    .values({
      orderNo: newOrderNo(),
      userId: auth.user.id,
      planId,
      amount: payable,
      status: 'pending',
      couponCode: couponCheck.discount > 0 ? code : '',
      createdAt: Date.now(),
    })
    .returning();

  return apiOk({
    id: created.id,
    order_no: created.orderNo,
    amount: payable,
    original: plan.price,
    discount: couponCheck.discount,
  });
}

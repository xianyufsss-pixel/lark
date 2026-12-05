import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders, plans, subscriptions } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 我的订阅：当前套餐状态 + 历史订单 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未登录', 401);
  const userId = auth.user.id;

  const now = Date.now();
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1);
  let current: {
    plan_id: number;
    plan_name: string;
    bonus_capacity: number;
    expires_at: number | null;
    expired: boolean;
  } | null = null;

  if (sub && sub.planId) {
    const expired = sub.expiresAt !== null && sub.expiresAt < now;
    const [plan] = await db.select().from(plans).where(eq(plans.id, sub.planId)).limit(1);
    current = {
      plan_id: sub.planId,
      plan_name: plan?.name ?? '已下架套餐',
      bonus_capacity: expired ? 0 : sub.bonusCapacity,
      expires_at: sub.expiresAt,
      expired,
    };
  }

  const myOrders = await db
    .select({
      id: orders.id,
      orderNo: orders.orderNo,
      planId: orders.planId,
      amount: orders.amount,
      status: orders.status,
      couponCode: orders.couponCode,
      paidAt: orders.paidAt,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(50);

  const planNames = new Map<number, string>();
  const planIds = [...new Set(myOrders.map((o) => o.planId))];
  for (const pid of planIds) {
    const [p] = await db.select({ id: plans.id, name: plans.name }).from(plans).where(eq(plans.id, pid)).limit(1);
    if (p) planNames.set(p.id, p.name);
  }

  return apiOk({
    current,
    orders: myOrders.map((o) => ({
      id: o.id,
      order_no: o.orderNo,
      plan_name: planNames.get(o.planId) ?? '套餐',
      amount: o.amount,
      status: o.status,
      coupon_code: o.couponCode || '',
      paid_at: o.paidAt,
      created_at: o.createdAt,
    })),
  });
}

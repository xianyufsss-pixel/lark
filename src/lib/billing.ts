import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from './db';
import { orders, plans, coupons, subscriptions, users } from './db/schema';
import { triggerWebhook } from './webhook';

export function newOrderNo() {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `LK${stamp}${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

/** 校验优惠券，返回抵扣金额（分） */
export function checkCoupon(code: string, amount: number): { ok: boolean; discount: number; message?: string } {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return { ok: true, discount: 0 };
  const [c] = db.select().from(coupons).where(eq(coupons.code, normalized)).limit(1).all();
  if (!c || !c.enabled) return { ok: false, discount: 0, message: '优惠券不存在或已停用' };
  if (c.expiresAt && c.expiresAt < Date.now()) return { ok: false, discount: 0, message: '优惠券已过期' };
  if (c.maxUse > 0 && c.used >= c.maxUse) return { ok: false, discount: 0, message: '优惠券已被领完' };
  if (amount < c.minAmount) return { ok: false, discount: 0, message: `订单满 ${(c.minAmount / 100).toFixed(2)} 元可用` };
  const discount = c.type === 'percent' ? Math.min(amount, Math.round((amount * c.value) / 100)) : Math.min(amount, c.value);
  return { ok: true, discount };
}

/** 支付成功后生效：升级角色组、增加容量、写订阅 */
export function activateOrder(orderId: number) {
  const [order] = db.select().from(orders).where(eq(orders.id, orderId)).limit(1).all();
  if (!order || order.status === 'paid') return false;
  const [plan] = db.select().from(plans).where(eq(plans.id, order.planId)).limit(1).all();
  if (!plan) return false;

  const now = Date.now();
  const expiresAt = plan.days > 0 ? now + plan.days * 86400_000 : null;
  db.update(orders).set({ status: 'paid', paidAt: now }).where(eq(orders.id, orderId)).run();

  // 核销优惠券
  if (order.couponCode) {
    db.update(coupons)
      .set({ used: sql`${coupons.used} + 1` })
      .where(eq(coupons.code, order.couponCode))
      .run();
  }

  // 写订阅（bonusCapacity 作为总额度记录，实际容量在 profile 计算时叠加）
  const [existing] = db.select().from(subscriptions).where(eq(subscriptions.userId, order.userId)).limit(1).all();
  if (existing) {
    db.update(subscriptions)
      .set({ planId: plan.id, roleGroupId: plan.roleGroupId, bonusCapacity: plan.bonusCapacity, expiresAt, updatedAt: now })
      .where(eq(subscriptions.userId, order.userId))
      .run();
  } else {
    db.insert(subscriptions)
      .values({ userId: order.userId, planId: plan.id, roleGroupId: plan.roleGroupId, bonusCapacity: plan.bonusCapacity, expiresAt, createdAt: now, updatedAt: now })
      .run();
  }

  // 套餐指定角色组则直接升级用户
  if (plan.roleGroupId) {
    db.update(users).set({ roleGroupId: plan.roleGroupId, vipExpiresAt: expiresAt }).where(eq(users.id, order.userId)).run();
  }
  try {
    triggerWebhook('order.paid', { order_id: order.id, order_no: order.orderNo, plan_id: plan.id, user_id: order.userId });
  } catch { /* ignore */ }
  return true;
}

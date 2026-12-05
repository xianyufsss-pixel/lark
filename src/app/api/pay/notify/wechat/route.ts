import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { activateOrder } from '@/lib/billing';
import { getPaymentSettings, wechatVerifyNotify } from '@/lib/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 微信支付 V3 回调：验证 WECHATPAY2-SHA256-RSA2048 签名后激活订单 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const map = await getPaymentSettings();
    const timestamp = req.headers.get('wechatpay-timestamp') || '';
    const nonce = req.headers.get('wechatpay-nonce') || '';
    const signature = req.headers.get('wechatpay-signature') || '';
    const serial = req.headers.get('wechatpay-serial') || '';

    if (!wechatVerifyNotify(map, timestamp, nonce, signature, body, serial)) {
      return Response.json({ code: 'SIGN_ERROR', message: '签名验证失败' }, { status: 401 });
    }

    // 解析资源：密文需用 APIv3 密钥 AES-256-GCM 解密（简化：仅取 out_trade_no 明文场景由平台证书解密）
    const json = JSON.parse(body) as {
      resource?: { ciphertext?: string; nonce?: string; associated_data?: string };
    };
    if (!json.resource?.ciphertext) return Response.json({ code: 'SUCCESS' });

    const { decryptResource } = await import('@/lib/payments');
    const resource = decryptResource(map, json.resource);
    const outTradeNo = String(resource?.out_trade_no || '');
    const tradeState = String(resource?.trade_state || '');
    if (tradeState !== 'SUCCESS' || !outTradeNo) return Response.json({ code: 'SUCCESS' });

    const [order] = await db.select().from(orders).where(eq(orders.orderNo, outTradeNo)).limit(1);
    if (order) activateOrder(order.id);
    return Response.json({ code: 'SUCCESS' });
  } catch {
    return Response.json({ code: 'FAIL', message: '处理失败' }, { status: 400 });
  }
}

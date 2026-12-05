'use client';

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatBytes } from '@/lib/utils';
import { QrCode } from './QrCode';

type Plan = { id: number; name: string; description: string; price: number; days: number; bonus_capacity: number };
type Order = { id: number; order_no: string; amount: number; status: string; pay_driver: string; created_at: number };

export function PricingView() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [coupon, setCoupon] = useState('');
  const [discount, setDiscount] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [p, o] = await Promise.all([
        fetch('/api/v2/billing/plans', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/v2/billing/orders', { cache: 'no-store' }).then((r) => r.json()),
      ]);
      if (p.status === 'success') setPlans(p.data.data);
      if (o.status === 'success') setOrders(o.data.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // PayPal 授权回跳：服务端捕获订单后才激活套餐
    const params = new URLSearchParams(window.location.search);
    if (params.get('paypal') === 'capture') {
      const orderId = Number(params.get('order'));
      if (orderId) {
        fetch('/api/pay/capture/paypal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order_id: orderId }),
        })
          .then((r) => r.json())
          .then((json) => {
            if (json.status === 'success') {
              toast('PayPal 支付成功，套餐已生效');
              void load();
              window.dispatchEvent(new Event('lark:uploaded'));
            } else {
              toast(json.message || 'PayPal 支付确认失败', 'error');
            }
          })
          .catch(() => toast('PayPal 支付确认失败', 'error'));
        window.history.replaceState({}, '', '/pricing');
      }
    }
  }, []);

  async function checkCoupon(amount: number) {
    if (!coupon.trim()) {
      setDiscount(0);
      return;
    }
    const res = await fetch('/api/v2/billing/coupons/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: coupon, amount }),
    });
    const json = await res.json();
    if (json.status !== 'success') {
      setDiscount(0);
      toast(json.message || '优惠券不可用', 'error');
      return;
    }
    setDiscount(json.data.discount);
    toast(`已抵扣 ¥${(json.data.discount / 100).toFixed(2)}`);
  }

  const [payDriver, setPayDriver] = useState<'demo' | 'alipay' | 'epay' | 'stripe' | 'paypal' | 'wechat' | 'unionpay'>('demo');
  const [qrText, setQrText] = useState('');

  async function buy(plan: Plan) {
    setBusy(plan.id);
    try {
      const res = await fetch('/api/v2/billing/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_id: plan.id, coupon }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '下单失败', 'error');
      const createdOrderId = json.data.id as number;
      const payRes = await fetch('/api/v2/billing/orders/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: json.data.id, driver: payDriver }),
      });
      const payJson = await payRes.json();
      if (payJson.status !== 'success') return toast(payJson.message || '支付失败', 'error');
      if (payJson.data.type === 'url') {
        window.location.href = payJson.data.url;
        return;
      }
      if (payJson.data.type === 'qr') {
        setQrText(payJson.data.qr);
        toast('请使用微信扫码支付，支付完成后订单自动生效', 'success');
        void load();
        return;
      }
      toast('支付成功，套餐已生效');
      void load();
      window.dispatchEvent(new Event('lark:uploaded'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="mx-auto max-w-[1000px] px-5 py-10">
      <div className="text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">Plans</p>
        <h1 className="mt-2 text-[30px] font-semibold tracking-tight">选择适合你的套餐</h1>
        <p className="mx-auto mt-3 max-w-[560px] text-[13px] leading-relaxed text-muted">
          购买后立即扩容并升级角色组。演示环境支付为模拟流程，不会产生真实扣款。
        </p>
      </div>

      <div className="mx-auto mt-6 flex max-w-[420px] gap-2">
        <select
          value={payDriver}
          onChange={(e) => setPayDriver(e.target.value as typeof payDriver)}
          className="input h-10 w-[150px]"
        >
          <option value="demo">演示支付</option>
          <option value="alipay">支付宝</option>
          <option value="epay">易支付</option>
          <option value="stripe">Stripe</option>
          <option value="wechat">微信支付</option>
          <option value="paypal">PayPal</option>
          <option value="unionpay">银联</option>
        </select>
        <input
          value={coupon}
          onChange={(e) => setCoupon(e.target.value)}
          placeholder="优惠码（可选）"
          className="input h-10 flex-1"
        />
        <button onClick={() => void checkCoupon(Math.max(...plans.map((p) => p.price), 0))} className="btn-outline h-10 px-4 text-[12.5px]">
          校验
        </button>
      </div>
      {qrText && (
        <div className="mx-auto mt-5 flex w-fit flex-col items-center gap-2 rounded-xl border border-line bg-surface p-4">
          <QrCode text={qrText} size={180} />
          <p className="text-[12px] text-muted">微信扫码支付</p>
        </div>
      )}
      {discount > 0 && <p className="mt-2 text-center text-[12px] text-accent">当前优惠码可抵扣 ¥{(discount / 100).toFixed(2)}</p>}

      {loading ? (
        <p className="mt-12 text-center text-[13px] text-muted">加载中…</p>
      ) : plans.length === 0 ? (
        <div className="mt-12 rounded-xl border border-dashed border-line py-16 text-center text-[13px] text-muted">
          管理员尚未配置套餐
        </div>
      ) : (
        <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => (
            <div key={p.id} className="card flex flex-col p-6">
              <h2 className="text-[17px] font-semibold">{p.name}</h2>
              {p.description && <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{p.description}</p>}
              <div className="mt-5">
                <span className="text-[30px] font-semibold tracking-tight">¥{((p.price - Math.min(discount, p.price)) / 100).toFixed(2)}</span>
                {discount > 0 && <span className="ml-2 text-[12px] text-muted line-through">¥{(p.price / 100).toFixed(2)}</span>}
                <span className="ml-1 text-[12px] text-muted">/ {p.days} 天</span>
              </div>
              <ul className="mt-5 flex-1 space-y-2 text-[12.5px] text-ink-soft">
                <li className="flex items-center gap-2">
                  <span className="text-accent">✓</span> 额外容量 {p.bonus_capacity > 0 ? formatBytes(p.bonus_capacity) : '无'}
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-accent">✓</span> 有效期 {p.days} 天
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-accent">✓</span> 立即生效
                </li>
              </ul>
              <button
                onClick={() => void buy(p)}
                disabled={busy !== null}
                className="btn-primary mt-6 h-10 w-full text-[13px]"
              >
                {busy === p.id ? '处理中…' : '立即购买'}
              </button>
            </div>
          ))}
        </div>
      )}

      {orders.length > 0 && (
        <section className="mt-14">
          <h2 className="text-[16px] font-semibold">我的订单</h2>
          <div className="card mt-4 divide-y divide-line-soft overflow-hidden">
            {orders.slice(0, 10).map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[12.5px]">
                <div>
                  <div className="font-mono text-[11.5px] text-muted">{o.order_no}</div>
                  <div className="mt-0.5">{new Date(o.created_at).toLocaleString('zh-CN')}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tabular-nums">¥{(o.amount / 100).toFixed(2)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${o.status === 'paid' ? 'bg-[#eeeeff] text-accent' : 'bg-[#efede7] text-muted'}`}>
                    {o.status === 'paid' ? '已支付' : '待支付'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

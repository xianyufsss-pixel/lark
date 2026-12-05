'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatBytes, formatDate } from '@/lib/utils';
import { PaymentsExtraPanel } from './PaymentsExtraPanel';

type Plan = {
  id: number; name: string; description: string; price: number; days: number;
  bonus_capacity: number; role_group_id: number | null; enabled: boolean; sort_order: number;
};
type Order = {
  id: number; order_no: string; amount: number; status: string; coupon_code: string;
  created_at: number; user: { id: number; name: string; email: string } | null;
};
type Coupon = {
  id: number; code: string; type: string; value: number; min_amount: number;
  max_use: number; used: number; expires_at: number | null; enabled: boolean;
};

export function BillingPanel() {
  const [tab, setTab] = useState<'plans' | 'orders' | 'coupons' | 'payments'>('plans');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);

  const load = useCallback(async () => {
    try {
      const [p, o, c] = await Promise.all([
        fetch('/api/v2/admin/plans', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/v2/admin/orders', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/v2/admin/coupons', { cache: 'no-store' }).then((r) => r.json()),
      ]);
      if (p.status === 'success') setPlans(p.data.data);
      if (o.status === 'success') setOrders(o.data.data);
      if (c.status === 'success') setCoupons(c.data.data);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function confirmOrder(id: number) {
    if (!window.confirm('确认已收款并激活套餐？')) return;
    const res = await fetch('/api/v2/admin/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '操作失败', 'error');
    toast('订单已激活');
    void load();
  }

  async function delPlan(id: number) {
    if (!window.confirm('删除这个套餐？')) return;
    const res = await fetch(`/api/v2/admin/plans?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '删除失败', 'error');
    toast('已删除');
    void load();
  }

  async function delCoupon(id: number) {
    const res = await fetch(`/api/v2/admin/coupons?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '删除失败', 'error');
    toast('已删除');
    void load();
  }

  return (
    <div>
      <h1 className="text-[24px] font-semibold tracking-tight">商业化</h1>
      <p className="mt-1 text-[13px] text-muted">管理套餐、订单、优惠券与在线支付渠道。</p>
      <div className="mt-6 flex gap-1 border-b border-line">
        {([['plans', '套餐'], ['orders', '订单'], ['coupons', '优惠券'], ['payments', '支付渠道']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`relative px-3.5 py-2.5 text-[13px] ${tab === k ? 'text-ink' : 'text-muted hover:text-ink-soft'}`}>
            {label}
            {tab === k && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ink" />}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === 'plans' && (
          <div className="space-y-3">
            {plans.length === 0 && <p className="card p-8 text-center text-[13px] text-muted">暂无套餐，请通过接口创建。</p>}
            {plans.map((p) => (
              <div key={p.id} className="card flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[14px] font-medium">{p.name}</h3>
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] ${p.enabled ? 'bg-[#eeeeff] text-accent' : 'bg-[#efede7] text-muted'}`}>
                      {p.enabled ? '上架' : '下架'}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] text-muted">
                    ¥{(p.price / 100).toFixed(2)} / {p.days} 天 · 容量 +{formatBytes(p.bonus_capacity)}
                  </p>
                </div>
                <button onClick={() => void delPlan(p.id)} className="shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] text-danger hover:bg-danger-soft">删除</button>
              </div>
            ))}
          </div>
        )}

        {tab === 'payments' && <PaymentsPanel />}

        {tab === 'orders' && (
          <div className="card divide-y divide-line-soft overflow-hidden">
            {orders.length === 0 && <p className="p-8 text-center text-[13px] text-muted">暂无订单</p>}
            {orders.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="font-mono text-[11.5px] text-muted">{o.order_no}</div>
                  <div className="mt-0.5 text-[12.5px]">{o.user?.name ?? '已删除用户'} · {o.user?.email ?? ''}</div>
                  <div className="mt-0.5 text-[11px] text-muted">{formatDate(o.created_at)}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tabular-nums text-[12.5px]">¥{(o.amount / 100).toFixed(2)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${o.status === 'paid' ? 'bg-[#eeeeff] text-accent' : 'bg-[#efede7] text-muted'}`}>
                    {o.status === 'paid' ? '已支付' : '待支付'}
                  </span>
                  {o.status !== 'paid' && (
                    <button onClick={() => void confirmOrder(o.id)} className="btn-outline h-8 px-3 text-[11.5px]">确认收款</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'coupons' && (
          <div className="card divide-y divide-line-soft overflow-hidden">
            {coupons.length === 0 && <p className="p-8 text-center text-[13px] text-muted">暂无优惠券，请通过接口创建。</p>}
            {coupons.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="font-mono text-[13px] font-medium">{c.code}</div>
                  <div className="mt-0.5 text-[11.5px] text-muted">
                    {c.type === 'percent' ? `${c.value}% 折扣` : `减 ¥${(c.value / 100).toFixed(2)}`} · 已用 {c.used}/{c.max_use || '∞'}
                  </div>
                </div>
                <button onClick={() => void delCoupon(c.id)} className="shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] text-danger hover:bg-danger-soft">删除</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


/* ---------------- 支付渠道配置 ---------------- */

function PaymentsPanel() {
  const [epay, setEpay] = useState({ url: '', pid: '', key: '', type: 'alipay' });
  const [alipay, setAlipay] = useState({ appId: '', privateKey: '', publicKey: '' });
  const [stripe, setStripe] = useState({ secret: '', webhookSecret: '' });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v2/admin/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json.status !== 'success') return;
        const m = json.data;
        setEpay({
          url: m.payment_epay_url || '',
          pid: m.payment_epay_pid || '',
          key: '',
          type: m.payment_epay_type || 'alipay',
        });
        setAlipay({ appId: m.payment_alipay_app_id || '', privateKey: '', publicKey: m.payment_alipay_public_key || '' });
        setStripe({ secret: '', webhookSecret: m.payment_stripe_webhook_secret || '' });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    try {
      const body: Record<string, string> = {
        payment_epay_url: epay.url,
        payment_epay_pid: epay.pid,
        payment_epay_type: epay.type,
        payment_alipay_app_id: alipay.appId,
        payment_alipay_public_key: alipay.publicKey,
        payment_stripe_webhook_secret: stripe.webhookSecret,
      };
      if (epay.key) body.payment_epay_key = epay.key;
      if (alipay.privateKey) body.payment_alipay_private_key = alipay.privateKey;
      if (stripe.secret) body.payment_stripe_secret = stripe.secret;
      const res = await fetch('/api/v2/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '保存失败');
      toast('支付渠道配置已保存');
    } catch (err) {
      toast(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="skeleton mt-5 h-[220px] rounded-xl" />;

  return (
    <div className="mt-5 space-y-4">
      <section className="card p-5">
        <h2 className="text-[14px] font-medium">易支付</h2>
        <p className="mt-1 text-[12px] text-muted">商户网关地址 + MD5 异步通知验签。支付成功后订单自动生效。</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input className="input h-9" value={epay.url} onChange={(e) => setEpay({ ...epay, url: e.target.value })} placeholder="网关地址，如 https://pay.example.com" />
          <input className="input h-9" value={epay.pid} onChange={(e) => setEpay({ ...epay, pid: e.target.value })} placeholder="商户 PID" />
          <input type="password" className="input h-9" value={epay.key} onChange={(e) => setEpay({ ...epay, key: e.target.value })} placeholder="商户密钥（留空不修改）" />
          <select className="input h-9" value={epay.type} onChange={(e) => setEpay({ ...epay, type: e.target.value })}>
            <option value="alipay">支付宝</option>
            <option value="wxpay">微信支付</option>
            <option value="qqpay">QQ 钱包</option>
          </select>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">支付宝当面付</h2>
        <p className="mt-1 text-[12px] text-muted">扫码支付：RSA2 签名下单，异步通知验签后激活订单。</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input className="input h-9" value={alipay.appId} onChange={(e) => setAlipay({ ...alipay, appId: e.target.value })} placeholder="App ID" />
          <textarea className="input h-24 resize-none font-mono text-[11.5px]" value={alipay.privateKey} onChange={(e) => setAlipay({ ...alipay, privateKey: e.target.value })} placeholder="商户应用私钥（留空不修改）" />
          <textarea className="input h-24 resize-none font-mono text-[11.5px]" value={alipay.publicKey} onChange={(e) => setAlipay({ ...alipay, publicKey: e.target.value })} placeholder="支付宝公钥（验签用）" />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">Stripe Checkout</h2>
        <p className="mt-1 text-[12px] text-muted">跳转 Stripe 收银台，Webhook（checkout.session.completed）验签后激活订单。</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input type="password" className="input h-9" value={stripe.secret} onChange={(e) => setStripe({ ...stripe, secret: e.target.value })} placeholder="Secret Key（sk_live_… / sk_test_…，留空不修改）" />
          <input className="input h-9" value={stripe.webhookSecret} onChange={(e) => setStripe({ ...stripe, webhookSecret: e.target.value })} placeholder="Webhook 签名密钥（whsec_…）" />
        </div>
        <p className="mt-2 text-[11px] text-muted">Webhook 回调地址：<code className="font-mono">/api/pay/notify/stripe</code></p>
      </section>

      <button onClick={() => void save()} disabled={saving} className="btn-primary h-9 px-4 text-[12.5px] disabled:opacity-50">
        {saving ? '保存中…' : '保存支付渠道配置'}
      </button>
      <p className="text-[11px] text-muted">
        异步回调地址：易支付 <code className="font-mono">/api/pay/notify/epay</code> · 支付宝 <code className="font-mono">/api/pay/notify/alipay</code> · Stripe <code className="font-mono">/api/pay/notify/stripe</code>
      </p>

      <div className="mt-6 border-t border-line pt-6">
        <h2 className="text-[15px] font-medium">更多支付渠道</h2>
        <p className="mt-1 text-[12px] text-muted">PayPal、微信支付、银联的商户参数配置。</p>
        <PaymentsExtraPanel />
      </div>
    </div>
  );
}

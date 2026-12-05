'use client';

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast';

/** PayPal / 微信支付 / 银联 的商户参数配置（独立于基础支付面板） */
export function PaymentsExtraPanel() {
  const [paypal, setPaypal] = useState({ clientId: '', secret: '', mode: 'sandbox' });
  const [wechat, setWechat] = useState({ mchId: '', serial: '', appId: '', apiKey: '', privateKey: '', cert: '' });
  const [unionpay, setUnionpay] = useState({ mchId: '', publicKey: '', privateKey: '', sandbox: false });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v2/admin/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json.status !== 'success') return;
        const m = json.data;
        setPaypal({ clientId: m.payment_paypal_client_id || '', secret: '', mode: m.payment_paypal_mode || 'sandbox' });
        setWechat({
          mchId: m.payment_wechat_mch_id || '', serial: m.payment_wechat_serial || '', appId: m.payment_wechat_app_id || '',
          apiKey: m.payment_wechat_api_key || '', privateKey: '', cert: m.payment_wechat_platform_certificate || '',
        });
        setUnionpay({ mchId: m.payment_unionpay_mch_id || '', publicKey: m.payment_unionpay_public_key || '', privateKey: '', sandbox: m.payment_unionpay_sandbox === '1' });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        payment_paypal_client_id: paypal.clientId,
        payment_paypal_mode: paypal.mode,
        payment_wechat_mch_id: wechat.mchId,
        payment_wechat_serial: wechat.serial,
        payment_wechat_app_id: wechat.appId,
        payment_wechat_api_key: wechat.apiKey,
        payment_wechat_platform_certificate: wechat.cert,
        payment_unionpay_mch_id: unionpay.mchId,
        payment_unionpay_public_key: unionpay.publicKey,
        payment_unionpay_sandbox: unionpay.sandbox ? '1' : '0',
      };
      if (paypal.secret) body.payment_paypal_secret = paypal.secret;
      if (wechat.privateKey) body.payment_wechat_private_key = wechat.privateKey;
      if (unionpay.privateKey) body.payment_unionpay_private_key = unionpay.privateKey;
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

  if (loading) return <div className="skeleton mt-5 h-[200px] rounded-xl" />;

  return (
    <div className="mt-5 space-y-4">
      <section className="card p-5">
        <h2 className="text-[14px] font-medium">PayPal</h2>
        <p className="mt-1 text-[12px] text-muted">Orders v2：创建订单跳转授权，用户回来后服务端主动捕获，捕获成功才生效。</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input className="input h-9" value={paypal.clientId} onChange={(e) => setPaypal({ ...paypal, clientId: e.target.value })} placeholder="Client ID" />
          <input type="password" className="input h-9" value={paypal.secret} onChange={(e) => setPaypal({ ...paypal, secret: e.target.value })} placeholder="Secret（留空不修改）" />
          <select className="input h-9" value={paypal.mode} onChange={(e) => setPaypal({ ...paypal, mode: e.target.value })}>
            <option value="sandbox">沙箱（测试）</option>
            <option value="live">生产环境</option>
          </select>
        </div>
        <p className="mt-2 text-[11px] text-muted">授权回跳地址：<code className="font-mono">/pricing?paypal=capture&amp;order=…</code>（在 PayPal 应用里配置 Return URL）</p>
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">微信支付（V3 Native 扫码）</h2>
        <p className="mt-1 text-[12px] text-muted">RSA-SHA256 签名下单，回调 APIv3 密钥解密 + 平台证书验签。</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input className="input h-9" value={wechat.mchId} onChange={(e) => setWechat({ ...wechat, mchId: e.target.value })} placeholder="商户号 mchid" />
          <input className="input h-9" value={wechat.appId} onChange={(e) => setWechat({ ...wechat, appId: e.target.value })} placeholder="AppID" />
          <input className="input h-9" value={wechat.serial} onChange={(e) => setWechat({ ...wechat, serial: e.target.value })} placeholder="商户证书序列号" />
          <input className="input h-9" value={wechat.apiKey} onChange={(e) => setWechat({ ...wechat, apiKey: e.target.value })} placeholder="APIv3 密钥" />
          <textarea className="input h-24 resize-none font-mono text-[11px]" value={wechat.privateKey} onChange={(e) => setWechat({ ...wechat, privateKey: e.target.value })} placeholder="商户私钥 PEM（留空不修改）" />
          <textarea className="input h-24 resize-none font-mono text-[11px]" value={wechat.cert} onChange={(e) => setWechat({ ...wechat, cert: e.target.value })} placeholder="微信支付平台证书公钥 PEM" />
        </div>
        <p className="mt-2 text-[11px] text-muted">回调地址：<code className="font-mono">/api/pay/notify/wechat</code></p>
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">银联全渠道</h2>
        <p className="mt-1 text-[12px] text-muted">RSA-SHA1 签名跳转收银台，后台通知验签后激活订单。</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input className="input h-9" value={unionpay.mchId} onChange={(e) => setUnionpay({ ...unionpay, mchId: e.target.value })} placeholder="商户号 merId" />
          <textarea className="input h-24 resize-none font-mono text-[11px]" value={unionpay.publicKey} onChange={(e) => setUnionpay({ ...unionpay, publicKey: e.target.value })} placeholder="银联公钥 PEM（验签）" />
          <textarea className="input h-24 resize-none font-mono text-[11px]" value={unionpay.privateKey} onChange={(e) => setUnionpay({ ...unionpay, privateKey: e.target.value })} placeholder="商户私钥 PEM（留空不修改）" />
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-[12px]">
            <input type="checkbox" checked={unionpay.sandbox} onChange={(e) => setUnionpay({ ...unionpay, sandbox: e.target.checked })} className="h-3.5 w-3.5 accent-[#5b54ff]" />
            沙箱环境
          </label>
        </div>
        <p className="mt-2 text-[11px] text-muted">回调地址：<code className="font-mono">/api/pay/notify/unionpay</code></p>
      </section>

      <button onClick={() => void save()} disabled={saving} className="btn-primary h-9 px-4 text-[12.5px] disabled:opacity-50">
        {saving ? '保存中…' : '保存以上支付渠道配置'}
      </button>
    </div>
  );
}

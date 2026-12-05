import crypto from 'node:crypto';
import { getAllSettings } from './settings';
import { decryptJSON } from './crypto';

/**
 * 真实支付驱动：易支付（MD5）、支付宝当面付（RSA2）、Stripe Checkout。
 * 全部零 SDK 依赖，签名/验签手写。
 */

type Settings = Record<string, string>;

/** 密钥类设置落库时经 AES-GCM 加密，读取时还原明文 */
function secretOf(raw: string): string {
  if (!raw) return '';
  // 非加密格式的旧数据直接当明文用，避免二次解密把值清空
  if (!raw.startsWith('v1.')) return raw;
  try {
    return decryptJSON<{ secret?: string }>(raw).secret ?? '';
  } catch {
    return raw;
  }
}

function decryptSettings(map: Settings): Settings {
  return {
    ...map,
    payment_epay_key: secretOf(map.payment_epay_key || ''),
    payment_alipay_private_key: secretOf(map.payment_alipay_private_key || ''),
    payment_stripe_secret: secretOf(map.payment_stripe_secret || ''),
    payment_paypal_secret: secretOf(map.payment_paypal_secret || ''),
    payment_wechat_private_key: secretOf(map.payment_wechat_private_key || ''),
    payment_unionpay_private_key: secretOf(map.payment_unionpay_private_key || ''),
  };
}

/** 读取并解密支付相关设置 */
export async function getPaymentSettings(): Promise<Settings> {
  const map = await getAllSettings();
  return decryptSettings(map);
}

/* =============== 易支付（商户网关，MD5 签名） =============== */

function epaySign(params: Record<string, string>, key: string) {
  const str = Object.keys(params)
    .filter((k) => k !== 'sign' && k !== 'sign_type' && params[k] !== '' && params[k] !== undefined)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('md5').update(`${str}${key}`).digest('hex');
}

export function epayConfigured(map: Settings) {
  return !!(map.payment_epay_url && map.payment_epay_pid && map.payment_epay_key);
}

export function epayPayUrl(map: Settings, orderNo: string, amountFen: number, title: string, notifyUrl: string, returnUrl: string): string {
  const params: Record<string, string> = {
    pid: map.payment_epay_pid,
    type: map.payment_epay_type || 'alipay',
    out_trade_no: orderNo,
    notify_url: notifyUrl,
    return_url: returnUrl,
    name: title,
    money: (amountFen / 100).toFixed(2),
  };
  params.sign = epaySign(params, map.payment_epay_key);
  params.sign_type = 'MD5';
  const base = map.payment_epay_url.replace(/\/+$/, '');
  return `${base}/submit.php?${new URLSearchParams(params).toString()}`;
}

export function epayVerifyNotify(map: Settings, params: Record<string, string>): boolean {
  if (!map.payment_epay_key) return false;
  const expected = epaySign(params, map.payment_epay_key);
  return params.sign === expected;
}

/* =============== 支付宝当面付（alipay.trade.precreate，RSA2 签名） =============== */

function pemWrap(raw: string, label: string) {
  const body = raw.replace(/-----(BEGIN|END)[^-]+-----/g, '').replace(/\s+/g, '');
  const lines = body.match(/.{1,64}/g)?.join('\n') ?? body;
  return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----`;
}

function alipaySignatureStr(params: Record<string, string>) {
  return Object.keys(params)
    .filter((k) => k !== 'sign' && k !== 'sign_type' && params[k] !== '' && params[k] !== undefined)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
}

export function alipayConfigured(map: Settings) {
  return !!(map.payment_alipay_app_id && map.payment_alipay_private_key && map.payment_alipay_public_key);
}

export async function alipayPrecreate(
  map: Settings,
  orderNo: string,
  amountFen: number,
  subject: string,
  notifyUrl: string,
): Promise<{ ok: boolean; qr?: string; message?: string }> {
  const bizContent = JSON.stringify({
    out_trade_no: orderNo,
    total_amount: (amountFen / 100).toFixed(2),
    subject,
  });
  const params: Record<string, string> = {
    app_id: map.payment_alipay_app_id,
    method: 'alipay.trade.precreate',
    charset: 'utf-8',
    sign_type: 'RSA2',
    timestamp: new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace('T', ' '),
    version: '1.0',
    notify_url: notifyUrl,
    biz_content: bizContent,
  };
  params.sign = crypto.createSign('RSA-SHA256').update(alipaySignatureStr(params)).sign(pemWrap(map.payment_alipay_private_key, 'RSA PRIVATE KEY'), 'base64');

  const res = await fetch('https://openapi.alipay.com/gateway.do', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const json = (await res.json()) as {
    alipay_trade_precreate_response?: { code?: string; msg?: string; sub_msg?: string; qr_code?: string };
    sign?: string;
  };
  const r = json.alipay_trade_precreate_response;
  if (!r || r.code !== '10000' || !r.qr_code) {
    return { ok: false, message: `支付宝下单失败：${r?.sub_msg || r?.msg || '未知错误'}` };
  }
  return { ok: true, qr: r.qr_code };
}

export function alipayVerifyNotify(map: Settings, params: Record<string, string>): boolean {
  if (!map.payment_alipay_public_key) return false;
  try {
    const str = alipaySignatureStr(params);
    return crypto.createVerify('RSA-SHA256').update(str).verify(pemWrap(map.payment_alipay_public_key, 'PUBLIC KEY'), params.sign || '', 'base64');
  } catch {
    return false;
  }
}

/* =============== Stripe Checkout（REST 直调） =============== */

export function stripeConfigured(map: Settings) {
  return !!map.payment_stripe_secret;
}

export async function stripeCheckout(
  map: Settings,
  orderNo: string,
  amountFen: number,
  title: string,
  successUrl: string,
  cancelUrl: string,
): Promise<{ ok: boolean; url?: string; message?: string }> {
  const body = new URLSearchParams({
    mode: 'payment',
    client_reference_id: orderNo,
    success_url: successUrl,
    cancel_url: cancelUrl,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'cny',
    'line_items[0][price_data][unit_amount]': String(amountFen),
    'line_items[0][price_data][product_data][name]': title,
  });
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${map.payment_stripe_secret}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });
  const json = (await res.json()) as { url?: string; error?: { message?: string } };
  if (!json.url) {
    return { ok: false, message: `Stripe 下单失败：${json.error?.message || '未知错误'}` };
  }
  return { ok: true, url: json.url };
}

export function stripeVerifyWebhook(payload: string, sigHeader: string, secret: string): boolean {
  const parts = Object.fromEntries(sigHeader.split(',').map((kv) => kv.split('=') as [string, string]));
  const ts = parts.t;
  const v1 = parts.v1;
  if (!ts || !v1) return false;
  // 容忍 5 分钟内的时钟偏移，防重放
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${ts}.${payload}`).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* =============== 统一入口 =============== */

export type PayDriver = 'demo' | 'epay' | 'alipay' | 'stripe' | 'paypal' | 'wechat' | 'unionpay';

export function driverEnabled(name: PayDriver, map: Settings): boolean {
  // 传入的 map 应已由 getPaymentSettings() 解密
  if (name === 'demo') return true;
  if (name === 'epay') return epayConfigured(map);
  if (name === 'alipay') return alipayConfigured(map);
  if (name === 'stripe') return stripeConfigured(map);
  if (name === 'paypal') return paypalConfigured(map);
  if (name === 'wechat') return wechatConfigured(map);
  if (name === 'unionpay') return unionpayConfigured(map);
  return false;
}

/* =============== PayPal Orders v2（OAuth token + 服务端 capture 确认） =============== */

export function paypalConfigured(map: Settings) {
  return !!(map.payment_paypal_client_id && map.payment_paypal_secret);
}

/** PayPal 沙箱/生产 API 根地址 */
function paypalBase(map: Settings) {
  return map.payment_paypal_mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

async function paypalToken(map: Settings): Promise<string> {
  const basic = Buffer.from(`${map.payment_paypal_client_id}:${secretOf(map.payment_paypal_secret || '')}`).toString('base64');
  const res = await fetch(`${paypalBase(map)}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`PayPal 鉴权失败（${res.status}）`);
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new Error('PayPal 未返回 access_token');
  return json.access_token;
}

/** 创建订单，返回 approval_url 供用户跳转授权 */
export async function paypalCreateOrder(
  map: Settings,
  orderNo: string,
  amountFen: number,
  title: string,
  returnUrl: string,
  cancelUrl: string,
): Promise<{ ok: boolean; url?: string; id?: string; message?: string }> {
  try {
    const token = await paypalToken(map);
    const res = await fetch(`${paypalBase(map)}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': orderNo,
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{ reference_id: orderNo, description: title.slice(0, 120), amount: { currency_code: 'CNY', value: (amountFen / 100).toFixed(2) } }],
        application_context: { return_url: returnUrl, cancel_url: cancelUrl, user_action: 'PAY_NOW' },
      }),
    });
    if (!res.ok) throw new Error(`PayPal 下单失败（${res.status}）：${(await res.text()).slice(0, 150)}`);
    const json = (await res.json()) as { id?: string; links?: { rel: string; href: string }[] };
    const approve = json.links?.find((l) => l.rel === 'approve')?.href;
    if (!approve) throw new Error('PayPal 未返回授权链接');
    return { ok: true, url: approve, id: json.id };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'PayPal 下单失败' };
  }
}

/** 用户授权后服务端主动捕获，捕获成功才激活订单 */
export async function paypalCapture(map: Settings, paypalOrderId: string): Promise<{ ok: boolean; state?: string; message?: string }> {
  try {
    const token = await paypalToken(map);
    const res = await fetch(`${paypalBase(map)}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `${paypalOrderId}-capture` },
      body: '{}',
    });
    if (!res.ok) throw new Error(`PayPal 捕获失败（${res.status}）`);
    const json = (await res.json()) as { status?: string };
    return { ok: json.status === 'COMPLETED', state: json.status };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'PayPal 捕获失败' };
  }
}

/* =============== 微信支付 V3（Native 扫码，RSA-SHA256 签名 + 回调验签） =============== */

export function wechatConfigured(map: Settings) {
  return !!(map.payment_wechat_mch_id && map.payment_wechat_serial && map.payment_wechat_private_key && map.payment_wechat_api_key);
}

function wechatSign(privateKeyPem: string, method: string, urlPath: string, timestamp: string, nonce: string, body: string) {
  const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${body}\n`;
  const key = crypto.createPrivateKey(pemWrap(privateKeyPem, 'PRIVATE KEY'));
  return crypto.sign('RSA-SHA256', Buffer.from(message), key).toString('base64');
}

function wechatAuth(map: Settings, method: string, urlPath: string, body: string) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomBytes(16).toString('hex');
  const sign = wechatSign(secretOf(map.payment_wechat_private_key || ''), method, urlPath, timestamp, nonce, body);
  return `WECHATPAY2-SHA256-RSA2048 mchid="${map.payment_wechat_mch_id}",nonce_str="${nonce}",signature="${sign}",timestamp="${timestamp}",serial_no="${map.payment_wechat_serial}"`;
}

export async function wechatNativePrecreate(
  map: Settings,
  orderNo: string,
  amountFen: number,
  title: string,
  notifyUrl: string,
): Promise<{ ok: boolean; qr?: string; message?: string }> {
  try {
    const urlPath = '/v3/pay/transactions/native';
    const body = JSON.stringify({
      mchid: map.payment_wechat_mch_id,
      out_trade_no: orderNo,
      appid: map.payment_wechat_app_id || '',
      description: title.slice(0, 120),
      notify_url: notifyUrl,
      amount: { total: amountFen, currency: 'CNY' },
    });
    const res = await fetch(`https://api.mch.weixin.qq.com${urlPath}`, {
      method: 'POST',
      headers: {
        Authorization: wechatAuth(map, 'POST', urlPath, body),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`微信支付下单失败（${res.status}）：${text.slice(0, 150)}`);
    const json = JSON.parse(text) as { code_url?: string };
    if (!json.code_url) throw new Error('微信支付未返回二维码链接');
    return { ok: true, qr: json.code_url };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : '微信支付下单失败' };
  }
}

/** 微信支付回调验签：WECHATPAY2-SHA256-RSA2048（平台证书验签） */
export function wechatVerifyNotify(
  map: Settings,
  timestamp: string,
  nonce: string,
  signature: string,
  body: string,
  serial: string,
): boolean {
  try {
    if (serial !== map.payment_wechat_serial) return false;
    const message = `${timestamp}\n${nonce}\n${body}\n`;
    const pub = crypto.createPublicKey(pemWrap(map.payment_wechat_platform_certificate || '', 'PUBLIC KEY'));
    return crypto.verify('RSA-SHA256', Buffer.from(message), pub, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

/* =============== 银联全渠道（RSA-SHA1 签名 + 回调验签） =============== */

export function unionpayConfigured(map: Settings) {
  return !!(map.payment_unionpay_mch_id && map.payment_unionpay_private_key && map.payment_unionpay_public_key);
}

/** 银联订单：返回前端跳转的支付页面 URL（消费接口） */
export async function unionpayPayUrl(
  map: Settings,
  orderNo: string,
  amountFen: number,
  title: string,
  notifyUrl: string,
  returnUrl: string,
): Promise<{ ok: boolean; url?: string; message?: string }> {
  try {
    const params: Record<string, string> = {
      version: '5.1.0',
      encoding: 'UTF-8',
      signMethod: '01',
      txnType: '01',
      txnSubType: '01',
      bizType: '000201',
      channelType: '07',
      accessType: '0',
      merId: map.payment_unionpay_mch_id,
      orderId: orderNo,
      txnTime: new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14),
      txnAmt: String(amountFen),
      currencyCode: '156',
      backUrl: returnUrl,
      frontUrl: returnUrl,
      orderDesc: title.slice(0, 60),
    };
    const signStr = unionpaySignStr(params);
    const key = crypto.createPrivateKey(pemWrap(secretOf(map.payment_unionpay_private_key || ''), 'PRIVATE KEY'));
    const signature = crypto.sign('RSA-SHA1', Buffer.from(signStr), key).toString('base64');
    const base = map.payment_unionpay_sandbox === '1' ? 'https://gateway.test.95516.com/gateway/api/frontTransReq.do' : 'https://gateway.95516.com/gateway/api/frontTransReq.do';
    const url = `${base}?${new URLSearchParams({ ...params, signature }).toString()}`;
    return { ok: true, url };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : '银联下单失败' };
  }
}

function unionpaySignStr(params: Record<string, string>) {
  const merged: Record<string, string> = { ...params, netSignType: '00' };
  return Object.keys(merged)
    .filter((k) => merged[k] !== '' && merged[k] !== undefined)
    .sort()
    .map((k) => `${k}=${merged[k]}`)
    .join('&');
}

/** 银联回调验签 */
export function unionpayVerifyNotify(map: Settings, params: Record<string, string>): boolean {
  try {
    const signature = params.signature;
    if (!signature) return false;
    const clean = { ...params };
    delete clean.signature;
    const signStr = unionpaySignStr(clean);
    const pub = crypto.createPublicKey(pemWrap(map.payment_unionpay_public_key || '', 'PUBLIC KEY'));
    return crypto.verify('RSA-SHA1', Buffer.from(signStr), pub, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

/* =============== 微信支付 APIv3 资源解密（AES-256-GCM） =============== */

/** 解密微信回调 resource，返回明文 JSON */
export function decryptResource(
  map: Settings,
  resource: { ciphertext?: string; nonce?: string; associated_data?: string },
): Record<string, unknown> {
  try {
    const key = Buffer.from(secretOf(map.payment_wechat_api_key || ''), 'utf8');
    const ciphertext = Buffer.from(resource.ciphertext || '', 'base64');
    const nonce = Buffer.from(resource.nonce || '', 'utf8');
    const aad = Buffer.from(resource.associated_data || '', 'utf8');
    const authTag = ciphertext.subarray(ciphertext.length - 16);
    const data = ciphertext.subarray(0, ciphertext.length - 16);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAuthTag(authTag);
    decipher.setAAD(aad);
    const decoded = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    return {};
  }
}

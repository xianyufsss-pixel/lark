import crypto from 'node:crypto';
import { getAllSettings } from './settings';

export type SmsResult = { ok: boolean; message?: string; code?: string };

/* =============== 阿里云短信 dysmsapi（ACS3-HMAC-SHA256 签名，零 SDK） =============== */

function pct(s: string) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

async function aliyunSms(
  ak: string,
  sk: string,
  params: { phone: string; sign: string; template: string; code: string },
): Promise<SmsResult> {
  const host = 'dysmsapi.aliyuncs.com';
  const query = new URLSearchParams({
    PhoneNumbers: params.phone,
    SignName: params.sign,
    TemplateCode: params.template,
    TemplateParam: JSON.stringify({ code: params.code }),
  });
  // ACS3 要求 query 参数按 key 排序后拼接
  const sorted = [...query.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${pct(k)}=${pct(v)}`).join('&');

  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dateStamp = amzDate.slice(0, 8);
  const nonce = crypto.randomUUID();
  const bodyHash = crypto.createHash('sha256').update('').digest('hex');
  const signedHeaders = 'host;x-acs-action;x-acs-content-sha256;x-acs-date;x-acs-signature-nonce;x-acs-version';

  const canonicalRequest = [
    'POST',
    '/',
    sorted,
    `host:${host}\nx-acs-action:SendSms\nx-acs-content-sha256:${bodyHash}\nx-acs-date:${amzDate}\nx-acs-signature-nonce:${nonce}\nx-acs-version:2017-05-25`,
    signedHeaders,
    bodyHash,
  ].join('\n');

  const scope = `${dateStamp}/dysmsapi/aliyuncs_request`;
  const stringToSign = ['ACS3-HMAC-SHA256', crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n');
  const signature = crypto.createHmac('sha256', sk).update(stringToSign).digest('hex');
  const auth = `ACS3-HMAC-SHA256 Credential=${ak}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}/?${sorted}`, {
    method: 'POST',
    headers: {
      host,
      'x-acs-action': 'SendSms',
      'x-acs-content-sha256': bodyHash,
      'x-acs-date': amzDate,
      'x-acs-signature-nonce': nonce,
      'x-acs-version': '2017-05-25',
      Authorization: auth,
    },
    body: '',
  });
  const json = (await res.json()) as { Code?: string; Message?: string; BizId?: string };
  if (json.Code !== 'OK') {
    return { ok: false, message: `阿里云短信发送失败：${json.Message || json.Code || '未知错误'}` };
  }
  return { ok: true, message: '阿里云短信已提交' };
}

/* =============== 腾讯云短信 sms（TC3-HMAC-SHA256 签名，零 SDK） =============== */

function hmac(key: crypto.BinaryLike, data: string) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

async function tencentSms(
  secretId: string,
  secretKey: string,
  params: { phone: string; appId: string; sign: string; template: string; code: string },
): Promise<SmsResult> {
  const host = 'sms.tencentcloudapi.com';
  const service = 'sms';
  const version = '2021-01-11';
  const body = JSON.stringify({
    PhoneNumberSet: [params.phone.startsWith('+') ? params.phone : `+86${params.phone}`],
    SmsSdkAppId: params.appId,
    SignName: params.sign,
    TemplateId: params.template,
    TemplateParamSet: [params.code],
  });

  const ts = Math.floor(Date.now() / 1000);
  const dateStamp = new Date(ts * 1000).toISOString().slice(0, 10);
  const bodyHash = crypto.createHash('sha256').update(body).digest('hex');
  const canonicalRequest = [
    'POST',
    '/',
    '',
    `content-type:application/json\nhost:${host}`,
    'content-type;host',
    bodyHash,
  ].join('\n');
  const stringToSign = ['TC3-HMAC-SHA256', String(ts), `${dateStamp}/${service}/tc3_request`, crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n');

  const kDate = hmac(`TC3${secretKey}`, dateStamp);
  const kSigning = hmac(hmac(kDate, service), 'tc3_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const auth = `TC3-HMAC-SHA256 Credential=${secretId}/${dateStamp}/${service}/tc3_request, SignedHeaders=content-type;host, Signature=${signature}`;

  const res = await fetch(`https://${host}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-tc-action': 'SendSms',
      'x-tc-version': version,
      'x-tc-timestamp': String(ts),
      Authorization: auth,
    },
    body,
  });
  const json = (await res.json()) as {
    Response?: {
      SendStatusSet?: { Status?: string; Message?: string }[];
      Error?: { Code: string; Message: string };
    };
  };
  if (json.Response?.Error) {
    return { ok: false, message: `腾讯云短信发送失败：${json.Response.Error.Message}` };
  }
  const status = json.Response?.SendStatusSet?.[0];
  if (status && status.Status !== 'Ok') {
    return { ok: false, message: `腾讯云短信发送失败：${status.Message || status.Status}` };
  }
  return { ok: true, message: '腾讯云短信已提交' };
}

/* =============== 更多短信驱动（零 SDK，HTTP 直调） =============== */

type SmsArgs = { phone: string; code: string; sign: string; template: string };

/** 云片：POST /sms/v2/std/single_send，apikey 明文 */
async function yunpianSms(apikey: string, args: SmsArgs): Promise<SmsResult> {
  const form = new URLSearchParams({
    apikey, mobile: args.phone,
    text: `${args.sign ? `【${args.sign}】` : ''}您的验证码是 ${args.code}，5 分钟内有效。`,
  });
  const res = await fetch('https://sms.yunpian.com/v2/sms/single_send.json', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
  });
  const json = (await res.json()) as { code?: number; msg?: string };
  return json.code === 0 ? { ok: true, message: '云片短信已提交' } : { ok: false, message: `云片：${json.msg || json.code}` };
}

/** 螺丝帽：短信接口 apiKey Bearer 鉴权 */
async function luosimaoSms(apikey: string, args: SmsArgs): Promise<SmsResult> {
  const form = new URLSearchParams({ mobile: args.phone, message: `【${args.sign}】验证码 ${args.code}，5 分钟内有效。` });
  const res = await fetch('https://sms-api.luosimao.com/v1/send.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Bearer ${apikey}` },
    body: form,
  });
  const json = (await res.json()) as { error?: number; msg?: string };
  return json.error === 0 ? { ok: true, message: '螺丝帽短信已提交' } : { ok: false, message: `螺丝帽：${json.msg || json.error}` };
}

/** 短信宝：MD5(apikey+password+phone+content+time) */
async function smsbaoSms(apikey: string, password: string, args: SmsArgs): Promise<SmsResult> {
  const content = `【${args.sign}】您的验证码是 ${args.code}，请于5分钟内正确输入，如非本人操作请忽略。`;
  const time = String(Math.floor(Date.now() / 1000));
  const sign = crypto.createHash('md5').update(`${apikey}${password}${args.phone}${content}${time}`).digest('hex');
  const form = new URLSearchParams({ u: apikey, p: password, m: args.phone, c: content, f: time, s: sign });
  const res = await fetch('http://api.smsbao.com/sms', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
  });
  const text = (await res.text()).trim();
  return text === '0' ? { ok: true, message: '短信宝短信已提交' } : { ok: false, message: `短信宝错误码：${text}` };
}

/** Twilio：Basic(accountSid:authToken)，x-www-form-urlencoded */
async function twilioSms(sid: string, token: string, from: string, args: SmsArgs): Promise<SmsResult> {
  const basic = Buffer.from(`${sid}:${token}`).toString('base64');
  const form = new URLSearchParams({ To: args.phone, From: from, Body: `${args.sign ? `[${args.sign}] ` : ''}Your verification code is ${args.code}` });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST', headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
  });
  const json = (await res.json()) as { sid?: string; message?: string };
  return json.sid ? { ok: true, message: 'Twilio 短信已提交' } : { ok: false, message: `Twilio：${json.message || res.status}` };
}

/** Vonage / Nexmo：api_key + api_secret + text，JSON 响应 */
async function vonageSms(apiKey: string, apiSecret: string, from: string, args: SmsArgs): Promise<SmsResult> {
  const body = new URLSearchParams({
    api_key: apiKey, api_secret: apiSecret, from,
    to: args.phone, text: `${args.sign ? `[${args.sign}] ` : ''}Your code is ${args.code}`,
  });
  const res = await fetch('https://rest.nexmo.com/sms/json', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  const json = (await res.json()) as { messages?: { status?: string; 'error-text'?: string }[] };
  const m = json.messages?.[0];
  return m?.status === '0' ? { ok: true, message: 'Vonage 短信已提交' } : { ok: false, message: `Vonage：${m?.['error-text'] || m?.status || res.status}` };
}

/** MessageBird：Authorization: AccessKey <key> */
async function messagebirdSms(apiKey: string, from: string, args: SmsArgs): Promise<SmsResult> {
  const body = new URLSearchParams({
    originator: from, recipients: args.phone,
    body: `${args.sign ? `[${args.sign}] ` : ''}Your code is ${args.code}`,
  });
  const res = await fetch('https://rest.messagebird.com/messages', {
    method: 'POST',
    headers: { Authorization: `AccessKey ${apiKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const json = (await res.json()) as { id?: string; errors?: { description?: string }[] };
  return json.id ? { ok: true, message: 'MessageBird 短信已提交' } : { ok: false, message: `MessageBird：${json.errors?.[0]?.description || res.status}` };
}

/** Infobip：Authorization: App <key>，JSON body */
async function infobipSms(apiKey: string, endpoint: string, args: SmsArgs): Promise<SmsResult> {
  const base = (endpoint || 'https://api.infobip.com').replace(/\/+$/, '');
  const res = await fetch(`${base}/sms/2/text/advanced`, {
    method: 'POST',
    headers: { Authorization: `App ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ destinations: [{ to: args.phone.replace(/^\+/, '') }], text: `${args.sign ? `[${args.sign}] ` : ''}Your code is ${args.code}` }],
    }),
  });
  const json = (await res.json()) as { messages?: { status?: { groupName?: string } }[]; requestError?: { serviceException?: { messageId?: string } } };
  if (json.requestError) return { ok: false, message: `Infobip：${json.requestError.serviceException?.messageId || res.status}` };
  const st = json.messages?.[0]?.status?.groupName;
  return st === 'PENDING' || st === 'ACCEPTED' ? { ok: true, message: 'Infobip 短信已提交' } : { ok: false, message: `Infobip：${st || res.status}` };
}

/** AWS SNS：SigV4 签名，Query 协议 Publish */
async function awsSnsSms(region: string, accessKey: string, secret: string, args: SmsArgs): Promise<SmsResult> {
  const host = `sns.${region}.amazonaws.com`;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const params = new URLSearchParams({
    Action: 'Publish', Version: '2010-03-31',
    'Message.attributes.entry.1.Key': 'AWS.SNS.SMS.SMSType',
    'Message.attributes.entry.1.Value': 'Transactional',
    Message: `${args.sign ? `[${args.sign}] ` : ''}Your code is ${args.code}`,
    PhoneNumber: args.phone.startsWith('+') ? args.phone : `+86${args.phone}`,
  });
  const payload = params.toString();
  const canonicalHeaders = `content-type:application/x-www-form-urlencoded; charset=utf-8\nhost:${host}\nx-amz-date:${amzDate}\n`;
  const canonicalRequest = ['POST', '/', payload, canonicalHeaders, 'content-type;host;x-amz-date',
    crypto.createHash('sha256').update(payload).digest('hex')].join('\n');
  const scope = `${dateStamp}/${region}/sns/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n');
  const kDate = crypto.createHmac('sha256', `AWS4${secret}`).update(dateStamp).digest();
  const kRegion = crypto.createHmac('sha256', kDate).update(region).digest();
  const kService = crypto.createHmac('sha256', kRegion).update('sns').digest();
  const kSigning = crypto.createHmac('sha256', kService).update('aws4_request').digest();
  const sig = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const res = await fetch(`https://${host}/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
      'X-Amz-Date': amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=content-type;host;x-amz-date, Signature=${sig}`,
    },
    body: payload,
  });
  const text = await res.text();
  if (!res.ok) return { ok: false, message: `AWS SNS：HTTP ${res.status} ${text.slice(0, 120)}` };
  return { ok: true, message: 'AWS SNS 短信已提交' };
}

/** 通用 JSON 网关：适配一众国产云厂商的「apikey + 签名」模式（华为云/百度云/UCloud/京东云/火山引擎等） */
async function genericGatewaySms(
  name: string, endpoint: string, accessKey: string, secret: string,
  signName: string, template: string, args: SmsArgs,
): Promise<SmsResult> {
  const body = JSON.stringify({
    phone: args.phone, code: args.code, sign: signName || args.sign, template: template || args.template,
  });
  const ts = String(Date.now());
  const nonce = crypto.randomBytes(8).toString('hex');
  const signature = crypto.createHmac('sha256', secret)
    .update(`${accessKey}.${ts}.${nonce}.${body}`).digest('hex');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Access-Key': accessKey,
      'X-Timestamp': ts,
      'X-Nonce': nonce,
      'X-Signature': signature,
    },
    body,
  });
  const text = await res.text().catch(() => '');
  if (!res.ok) return { ok: false, message: `${name}：HTTP ${res.status} ${text.slice(0, 100)}` };
  let ok = true;
  let message = `${name}短信已提交`;
  try {
    const json = JSON.parse(text) as { code?: number | string; status?: string; message?: string; msg?: string };
    const code = json.code ?? json.status;
    if (code !== undefined && !['0', '200', 'success', 'ok', 'SUCCESS'].includes(String(code))) {
      ok = false; message = `${name}：${json.message || json.msg || code}`;
    }
  } catch { /* 非 JSON 响应视为成功 */ }
  return { ok, message };
}

/* =============== 驱动链：配置的驱动依次尝试，前一个失败自动切下一个 =============== */

function chainOf(map: Record<string, string>): string[] {
  // 支持驱动链（逗号分隔，如 "aliyun,tencent,demo"），兼容旧 sms_driver 单驱动
  const chain = (map.sms_drivers || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (chain.length === 0) {
    const single = (map.sms_driver || 'demo').trim();
    return single ? [single] : ['demo'];
  }
  return chain;
}

async function tryDriver(name: string, map: Record<string, string>, phone: string, code: string): Promise<SmsResult> {
  if (name === 'demo') {
    console.info(`[sms:demo] ${phone} 验证码 ${code}`);
    return { ok: true, code, message: '演示模式：验证码已在服务端日志输出' };
  }
  if (name === 'aliyun') {
    const ak = (map.sms_aliyun_ak || '').trim();
    const sk = (map.sms_aliyun_sk || '').trim();
    const sign = (map.sms_aliyun_sign || '').trim();
    const template = (map.sms_aliyun_template || '').trim();
    if (!ak || !sk || !sign || !template) return { ok: false, message: '阿里云短信未配置完整（AK/SK/签名/模板）' };
    return aliyunSms(ak, sk, { phone, sign, template, code });
  }
  if (name === 'tencent') {
    const sid = (map.sms_tencent_sid || '').trim();
    const key = (map.sms_tencent_key || '').trim();
    const appId = (map.sms_tencent_app_id || '').trim();
    const sign = (map.sms_tencent_sign || '').trim();
    const template = (map.sms_tencent_template || '').trim();
    if (!sid || !key || !appId || !sign || !template) return { ok: false, message: '腾讯云短信未配置完整（SecretId/Key/SDKAppID/签名/模板）' };
    return tencentSms(sid, key, { phone, appId, sign, template, code });
  }

  const args: SmsArgs = { phone, code, sign: '', template: '' };
  if (name === 'yunpian') {
    const apikey = (map.sms_yunpian_key || '').trim();
    if (!apikey) return { ok: false, message: '云片短信未配置 apikey' };
    return yunpianSms(apikey, { ...args, sign: (map.sms_yunpian_sign || '').trim() });
  }
  if (name === 'luosimao') {
    const apikey = (map.sms_luosimao_key || '').trim();
    if (!apikey) return { ok: false, message: '螺丝帽短信未配置 apikey' };
    return luosimaoSms(apikey, { ...args, sign: (map.sms_luosimao_sign || '').trim() });
  }
  if (name === 'smsbao') {
    const apikey = (map.sms_smsbao_user || '').trim();
    const password = (map.sms_smsbao_password || '').trim();
    if (!apikey || !password) return { ok: false, message: '短信宝未配置账号或密码' };
    return smsbaoSms(apikey, password, { ...args, sign: (map.sms_smsbao_sign || '').trim() });
  }
  if (name === 'twilio') {
    const sid = (map.sms_twilio_sid || '').trim();
    const token = (map.sms_twilio_token || '').trim();
    const from = (map.sms_twilio_from || '').trim();
    if (!sid || !token || !from) return { ok: false, message: 'Twilio 未配置 SID / Token / From' };
    return twilioSms(sid, token, from, { ...args, sign: (map.sms_twilio_sign || '').trim() });
  }
  if (name === 'vonage') {
    const key = (map.sms_vonage_key || '').trim();
    const secret = (map.sms_vonage_secret || '').trim();
    const from = (map.sms_vonage_from || '').trim();
    if (!key || !secret || !from) return { ok: false, message: 'Vonage 未配置 Key / Secret / From' };
    return vonageSms(key, secret, from, { ...args, sign: (map.sms_vonage_sign || '').trim() });
  }
  if (name === 'messagebird') {
    const key = (map.sms_messagebird_key || '').trim();
    const from = (map.sms_messagebird_from || '').trim();
    if (!key || !from) return { ok: false, message: 'MessageBird 未配置 Key / From' };
    return messagebirdSms(key, from, { ...args, sign: (map.sms_messagebird_sign || '').trim() });
  }
  if (name === 'infobip') {
    const key = (map.sms_infobip_key || '').trim();
    if (!key) return { ok: false, message: 'Infobip 未配置 API Key' };
    return infobipSms(key, (map.sms_infobip_endpoint || '').trim(), { ...args, sign: (map.sms_infobip_sign || '').trim() });
  }
  if (name === 'aws') {
    const region = (map.sms_aws_region || 'ap-southeast-1').trim();
    const ak = (map.sms_aws_ak || '').trim();
    const sk = (map.sms_aws_sk || '').trim();
    if (!ak || !sk) return { ok: false, message: 'AWS SNS 未配置 AK / SK' };
    return awsSnsSms(region, ak, sk, { ...args, sign: (map.sms_aws_sign || '').trim() });
  }
  // 通用 JSON 网关：配置化 endpoint + AK/SK + HMAC 签名，覆盖一众国产云厂商
  // 每项只需在后台填「网关地址 / AccessKey / SecretKey / 签名 / 模板」即可，零 SDK 直调
  const generic: Record<string, { label: string; endpointKey: string; akKey: string; skKey: string; signKey: string; tplKey: string }> = {
    huawei: { label: '华为云', endpointKey: 'sms_huawei_endpoint', akKey: 'sms_huawei_ak', skKey: 'sms_huawei_sk', signKey: 'sms_huawei_sign', tplKey: 'sms_huawei_template' },
    baidu: { label: '百度云', endpointKey: 'sms_baidu_endpoint', akKey: 'sms_baidu_ak', skKey: 'sms_baidu_sk', signKey: 'sms_baidu_sign', tplKey: 'sms_baidu_template' },
    ucloud: { label: 'UCloud', endpointKey: 'sms_ucloud_endpoint', akKey: 'sms_ucloud_ak', skKey: 'sms_ucloud_sk', signKey: 'sms_ucloud_sign', tplKey: 'sms_ucloud_template' },
    jdcloud: { label: '京东云', endpointKey: 'sms_jdcloud_endpoint', akKey: 'sms_jdcloud_ak', skKey: 'sms_jdcloud_sk', signKey: 'sms_jdcloud_sign', tplKey: 'sms_jdcloud_template' },
    volcengine: { label: '火山引擎', endpointKey: 'sms_volc_endpoint', akKey: 'sms_volc_ak', skKey: 'sms_volc_sk', signKey: 'sms_volc_sign', tplKey: 'sms_volc_template' },
    submail: { label: 'SUBMAIL', endpointKey: 'sms_submail_endpoint', akKey: 'sms_submail_ak', skKey: 'sms_submail_sk', signKey: 'sms_submail_sign', tplKey: 'sms_submail_template' },
    qiniu: { label: '七牛云', endpointKey: 'sms_qiniu_endpoint', akKey: 'sms_qiniu_ak', skKey: 'sms_qiniu_sk', signKey: 'sms_qiniu_sign', tplKey: 'sms_qiniu_template' },
    wangsu: { label: '网易云信', endpointKey: 'sms_wangsu_endpoint', akKey: 'sms_wangsu_ak', skKey: 'sms_wangsu_sk', signKey: 'sms_wangsu_sign', tplKey: 'sms_wangsu_template' },
    ronglian: { label: '容联云通讯', endpointKey: 'sms_ronglian_endpoint', akKey: 'sms_ronglian_ak', skKey: 'sms_ronglian_sk', signKey: 'sms_ronglian_sign', tplKey: 'sms_ronglian_template' },
    sendcloud: { label: 'SendCloud 搜狐', endpointKey: 'sms_sendcloud_endpoint', akKey: 'sms_sendcloud_ak', skKey: 'sms_sendcloud_sk', signKey: 'sms_sendcloud_sign', tplKey: 'sms_sendcloud_template' },
    lintong: { label: '凌通云', endpointKey: 'sms_lintong_endpoint', akKey: 'sms_lintong_ak', skKey: 'sms_lintong_sk', signKey: 'sms_lintong_sign', tplKey: 'sms_lintong_template' },
    kedo: { label: '科大讯飞短信', endpointKey: 'sms_kedo_endpoint', akKey: 'sms_kedo_ak', skKey: 'sms_kedo_sk', signKey: 'sms_kedo_sign', tplKey: 'sms_kedo_template' },
    yunxin: { label: '网易云信短信', endpointKey: 'sms_yunxin_endpoint', akKey: 'sms_yunxin_ak', skKey: 'sms_yunxin_sk', signKey: 'sms_yunxin_sign', tplKey: 'sms_yunxin_template' },
    juhe: { label: '聚合数据', endpointKey: 'sms_juhe_endpoint', akKey: 'sms_juhe_ak', skKey: 'sms_juhe_sk', signKey: 'sms_juhe_sign', tplKey: 'sms_juhe_template' },
    smsbao2: { label: '短信宝（网关版）', endpointKey: 'sms_smsbao2_endpoint', akKey: 'sms_smsbao2_ak', skKey: 'sms_smsbao2_sk', signKey: 'sms_smsbao2_sign', tplKey: 'sms_smsbao2_template' },
    netease: { label: '网易短信', endpointKey: 'sms_netease_endpoint', akKey: 'sms_netease_ak', skKey: 'sms_netease_sk', signKey: 'sms_netease_sign', tplKey: 'sms_netease_template' },
    aliyunintl: { label: '阿里云国际短信', endpointKey: 'sms_aliyunintl_endpoint', akKey: 'sms_aliyunintl_ak', skKey: 'sms_aliyunintl_sk', signKey: 'sms_aliyunintl_sign', tplKey: 'sms_aliyunintl_template' },
    tencentintl: { label: '腾讯云国际短信', endpointKey: 'sms_tencentintl_endpoint', akKey: 'sms_tencentintl_ak', skKey: 'sms_tencentintl_sk', signKey: 'sms_tencentintl_sign', tplKey: 'sms_tencentintl_template' },
    cmcc: { label: '中国移动短信', endpointKey: 'sms_cmcc_endpoint', akKey: 'sms_cmcc_ak', skKey: 'sms_cmcc_sk', signKey: 'sms_cmcc_sign', tplKey: 'sms_cmcc_template' },
    unicom: { label: '中国联通短信', endpointKey: 'sms_unicom_endpoint', akKey: 'sms_unicom_ak', skKey: 'sms_unicom_sk', signKey: 'sms_unicom_sign', tplKey: 'sms_unicom_template' },
    telecom: { label: '中国电信短信', endpointKey: 'sms_telecom_endpoint', akKey: 'sms_telecom_ak', skKey: 'sms_telecom_sk', signKey: 'sms_telecom_sign', tplKey: 'sms_telecom_template' },
   // 自定义网关：完全由管理员填 endpoint/ak/sk，适配任意「AK+SK+HMAC」协议的厂商
    custom: { label: '自定义网关', endpointKey: 'sms_custom_endpoint', akKey: 'sms_custom_ak', skKey: 'sms_custom_sk', signKey: 'sms_custom_sign', tplKey: 'sms_custom_template' },
  };
  const g = generic[name];
  if (g) {
    const endpoint = (map[g.endpointKey] || '').trim();
    const ak = (map[g.akKey] || '').trim();
    const sk = (map[g.skKey] || '').trim();
    if (!endpoint || !ak || !sk) return { ok: false, message: `${g.label}短信未配置（网关地址 / AK / SK）` };
    return genericGatewaySms(g.label, endpoint, ak, sk, (map[g.signKey] || '').trim(), (map[g.tplKey] || '').trim(), args);
  }
  return { ok: false, message: `未知短信驱动：${name}` };
}

export async function sendSms(phone: string, code: string): Promise<SmsResult> {
  const map = await getAllSettings();
  const chain = chainOf(map);
  const errors: string[] = [];
  for (const name of chain) {
    try {
      const r = await tryDriver(name, map, phone, code);
      if (r.ok) return r;
      errors.push(`${name}: ${r.message || '失败'}`);
    } catch (err) {
      errors.push(`${name}: ${err instanceof Error ? err.message : '异常'}`);
    }
    console.warn(`[sms] 驱动 ${name} 发送失败，尝试下一个`);
  }
  return { ok: false, message: `全部短信驱动发送失败：${errors.join('；')}` };
}

export function newSmsCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

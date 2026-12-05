import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from './db';
import { images, moderationLogs } from './db/schema';
import { getAllSettings } from './settings';
import { decryptJSON } from './crypto';

export type ModerationLabel = 'pass' | 'review' | 'block';

export type ModerationResult = {
  label: ModerationLabel;
  /** 0-100，风险分（越高越危险） */
  score: number;
  provider: string;
  detail?: string;
};

type DriveName = 'none' | 'aliyun' | 'tencent' | 'baidu' | 'moderatecontent' | 'nsfw' | 'ai' | 'demo';

/** 密钥类设置为 AES-GCM 加密存储，读取时还原明文 */
function secretOf(raw: string): string {
  if (!raw) return '';
  if (!raw.startsWith('v1.')) return raw;
  try {
    return decryptJSON<{ secret?: string }>(raw).secret ?? '';
  } catch {
    return raw;
  }
}

function imageMime(filename: string): string {
  const ext = filename.toLowerCase().split('.').pop() || 'jpg';
  return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' } as Record<string, string>)[ext] || 'image/jpeg';
}

function pickLabel(score: number, thresholds: { block: number; review: number }): ModerationLabel {
  if (score >= thresholds.block) return 'block';
  if (score >= thresholds.review) return 'review';
  return 'pass';
}

/* =============== 阿里云内容安全（Green CIP，ACS3-HMAC-SHA256 签名） =============== */

function sha256Hex(data: crypto.BinaryLike) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key: crypto.BinaryLike, data: string) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

async function aliyunImageModeration(
  accessKeyId: string,
  accessKeySecret: string,
  region: string,
  base64: string,
  thresholds: { block: number; review: number },
): Promise<ModerationResult> {
  const host = `green-cip.${region}.aliyuncs.com`;
  const action = 'ImageModeration';
  const body = JSON.stringify({
    Service: 'baselineCheck',
    ServiceParameters: JSON.stringify({ dataId: `lark-${Date.now()}`, imageData: base64 }),
  });

  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dateStamp = amzDate.slice(0, 8);
  const nonce = crypto.randomUUID();

  const signedHeaders = 'content-type;host;x-acs-action;x-acs-content-sha256;x-acs-date;x-acs-signature-nonce;x-acs-version';
  const bodyHash = sha256Hex(body);
  const canonicalRequest = [
    'POST',
    '/',
    '',
    `content-type:application/json\nhost:${host}\nx-acs-action:${action}\nx-acs-content-sha256:${bodyHash}\nx-acs-date:${amzDate}\nx-acs-signature-nonce:${nonce}\nx-acs-version:2022-03-02`,
    signedHeaders,
    bodyHash,
  ].join('\n');

  const scope = `${dateStamp}/green-cip/aliyuncs_request`;
  const stringToSign = ['ACS3-HMAC-SHA256', sha256Hex(canonicalRequest)].join('\n');
  const signature = crypto.createHmac('sha256', accessKeySecret).update(stringToSign).digest('hex');

  const auth = `ACS3-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}/`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host,
      'x-acs-action': action,
      'x-acs-content-sha256': bodyHash,
      'x-acs-date': amzDate,
      'x-acs-signature-nonce': nonce,
      'x-acs-version': '2022-03-02',
      Authorization: auth,
    },
    body,
  });
  const json = (await res.json()) as {
    Code?: number;
    Data?: { Result?: { Label?: string; Confidence?: number }[] };
    Message?: string;
  };
  if (json.Code !== 200 || !json.Data) {
    throw new Error(json.Message || `阿里云审核失败（code=${json.Code}）`);
  }
  const top = (json.Data.Result ?? [])[0];
  const label = String(top?.Label ?? 'none');
  const confidence = Number(top?.Confidence ?? 0);
  // 阿里云 label: none=正常；porn/virus 等 + confidence 0-100
  const risk = label === 'none' ? 0 : confidence;
  return { label: pickLabel(risk, thresholds), score: risk, provider: 'aliyun', detail: `${label} ${confidence}` };
}

/* =============== 腾讯云天御（TC3-HMAC-SHA256 签名） =============== */

async function tencentImageModeration(
  secretId: string,
  secretKey: string,
  base64: string,
  thresholds: { block: number; review: number },
): Promise<ModerationResult> {
  const host = 'cms.tencentcloudapi.com';
  const service = 'cms';
  const version = '2019-12-21';
  const action = 'ImageModeration';
  const body = JSON.stringify({ BusinessType: 'Gray', FileContent: base64 });

  const now = new Date();
  const ts = Math.floor(now.getTime() / 1000);
  const dateStamp = new Date(ts * 1000).toISOString().slice(0, 10);

  const canonicalRequest = [
    'POST',
    '/',
    '',
    `content-type:application/json\nhost:${host}`,
    'content-type;host',
    sha256Hex(body),
  ].join('\n');
  const stringToSign = ['TC3-HMAC-SHA256', String(ts), `${dateStamp}/${service}/tc3_request`, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`TC3${secretKey}`, dateStamp);
  const kService = hmac(kDate, service);
  const kSigning = hmac(kService, 'tc3_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const auth = `TC3-HMAC-SHA256 Credential=${secretId}/${dateStamp}/${service}/tc3_request, SignedHeaders=content-type;host, Signature=${signature}`;

  const res = await fetch(`https://${host}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-tc-action': action,
      'x-tc-version': version,
      'x-tc-timestamp': String(ts),
      Authorization: auth,
    },
    body,
  });
  const json = (await res.json()) as {
    Response?: {
      Suggestion?: string;
      Label?: string;
      Score?: number;
      Error?: { Code: string; Message: string };
    };
  };
  if (json.Response?.Error) {
    throw new Error(`腾讯云审核失败：${json.Response.Error.Message}`);
  }
  const suggestion = json.Response?.Suggestion ?? 'Pass';
  const score = Number(json.Response?.Score ?? 0);
  // Suggestion: Pass / Review / Block
  const label: ModerationLabel = suggestion === 'Block' ? 'block' : suggestion === 'Review' ? 'review' : 'pass';
  return {
    label: label === 'pass' ? pickLabel(score, thresholds) : label,
    score,
    provider: 'tencent',
    detail: `${json.Response?.Label ?? ''} ${score}`,
  };
}

/* =============== 百度内容审核（AI 内容安全，AccessToken 鉴权） =============== */

let baiduToken: { token: string; expires: number } | null = null;
async function baiduAccessToken(key: string, secret: string): Promise<string> {
  if (baiduToken && baiduToken.expires > Date.now() + 60_000) return baiduToken.token;
  const url = `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${encodeURIComponent(key)}&client_secret=${encodeURIComponent(secret)}`;
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
  const json = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!json.access_token) throw new Error(json.error_description || '百度 AccessToken 获取失败');
  baiduToken = { token: json.access_token, expires: Date.now() + (json.expires_in || 2592000) * 1000 };
  return baiduToken.token;
}

async function baiduModeration(
  key: string,
  secret: string,
  base64: string,
  thresholds: { block: number; review: number },
): Promise<ModerationResult> {
  const token = await baiduAccessToken(key, secret);
  const body = new URLSearchParams({ image: base64 });
  const res = await fetch(`https://aip.baidubce.com/rest/2.0/solution/v1/img_censor/v2/user_defined?access_token=${token}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const json = (await res.json()) as {
    conclusion?: string;
    data?: { subType?: { type?: string; probability?: number }[] };
    error_msg?: string;
  };
  if (json.error_msg) throw new Error(`百度审核失败：${json.error_msg}`);
  // conclusion: 合规 / 不合规 / 疑似 / 审核失败
  let risk = 0;
  let label: ModerationLabel = 'pass';
  if (json.conclusion === '不合规') { risk = 95; label = 'block'; }
  else if (json.conclusion === '疑似') { risk = 70; label = 'review'; }
  else {
    const top = (json.data?.subType || []).reduce((m, s) => Math.max(m, Number(s.probability) || 0), 0);
    risk = top;
    label = pickLabel(risk, thresholds);
  }
  return { label, score: risk, provider: 'baidu', detail: json.conclusion };
}

/* =============== ModerateContent（海外内容审核，API Key 鉴权） =============== */

async function moderateContentModeration(
  apiKey: string,
  base64: string,
  mime: string,
  thresholds: { block: number; review: number },
): Promise<ModerationResult> {
  const res = await fetch('https://api.moderatecontent.com/api/v2/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: apiKey, url: `data:${mime};base64,${base64}` }),
  });
  const json = (await res.json()) as {
    error?: number;
    predictions?: Record<string, number>;
  };
  if (json.error !== undefined && json.error !== 0) throw new Error(`ModerateContent 审核失败（error=${json.error}）`);
  const preds = json.predictions || {};
  let risk = 0;
  for (const [k, v] of Object.entries(preds)) {
    if (/erotic|porn|nudity|violence/i.test(k)) risk = Math.max(risk, Number(v) || 0);
  }
  return { label: pickLabel(risk, thresholds), score: risk, provider: 'moderatecontent', detail: JSON.stringify(preds).slice(0, 300) };
}

/* =============== 本地 NSFW 启发式（肤色比例 + 边缘密度，零依赖） =============== */

async function localNsfwModeration(
  buf: Buffer,
  thresholds: { block: number; review: number },
): Promise<ModerationResult> {
  const { skinRatio } = await import('./perceptual');
  const ratio = await skinRatio(buf);
  // 肤色占比越高风险越高；仅作启发式参考，疑似转人工
  const risk = Math.round(Math.min(100, ratio * 130));
  return {
    label: pickLabel(risk, thresholds),
    score: risk,
    provider: 'nsfw',
    detail: `肤色占比 ${(ratio * 100).toFixed(1)}%（本地启发式）`,
  };
}

/* =============== AI 大模型审核（复用 lib/ai.ts，违规 80 / 疑似 50） =============== */

async function aiModelModeration(
  image: Buffer,
  mime: string,
  thresholds: { block: number; review: number },
): Promise<ModerationResult> {
  const { getAiConfig, aiVision, parseJsonLoose } = await import('./ai');
  const cfg = await getAiConfig();
  const prompt = `你是内容安全审核员。请判断这张图片是否包含色情、暴力、血腥等违规内容，输出严格 JSON：
{"score": 0-100 的风险分（越高越违规）,"reason":"简短中文理由"}
只输出 JSON。`;
  const raw = await aiVision(prompt, image, mime, cfg);
  const parsed = parseJsonLoose<{ score?: number; reason?: string }>(raw);
  const risk = Math.min(100, Math.max(0, Number(parsed?.score) || 0));
  return {
    label: pickLabel(risk, thresholds),
    score: risk,
    provider: `ai:${cfg.provider}${cfg.demo ? ':demo' : ''}`,
    detail: String(parsed?.reason || '').slice(0, 300),
  };
}

/* =============== demo 模式（本地演示审核流程） =============== */

function demoModeration(filename: string, size: number): ModerationResult {
  const name = filename.toLowerCase();
  if (name.includes('block') || name.includes('nsfw') || name.includes('forbidden')) {
    return { label: 'block', score: 95, provider: 'demo', detail: '文件名命中演示规则' };
  }
  if (name.includes('review') || name.includes('check') || name.includes('suspect')) {
    return { label: 'review', score: 75, provider: 'demo', detail: '文件名命中演示规则' };
  }
  return { label: 'pass', score: size % 17, provider: 'demo' };
}

/* =============== 对外主入口 =============== */

let lastCheck = 0;
let cachedDriver: DriveName | null = null;
let cachedConfig: Record<string, string> = {};

async function driverConfig() {
  // 60s 缓存，避免每次上传都读配置表
  if (cachedDriver !== null && Date.now() - lastCheck < 60_000) {
    return { driver: cachedDriver, config: cachedConfig };
  }
  const map = await getAllSettings();
  cachedDriver = (map.moderation_driver as DriveName) || 'none';
  cachedConfig = map;
  lastCheck = Date.now();
  return { driver: cachedDriver, config: cachedConfig };
}

export function invalidateModerationCache() {
  cachedDriver = null;
}

export async function isModerationEnabled(): Promise<boolean> {
  const { driver } = await driverConfig();
  return driver !== 'none';
}

export type ModerationMode = 'async' | 'sync' | 'strict';

/** 审核时机：async=异步不阻断；sync=同步命中 block 直接拒绝；strict=sync + review 也拒绝 */
export async function getModerationMode(): Promise<ModerationMode> {
  const { config } = await driverConfig();
  const m = String(config.moderation_mode || 'async');
  return m === 'sync' || m === 'strict' ? m : 'async';
}

/**
 * 同步审核决策：返回 null 表示放行，否则返回给客户端的拒绝原因。
 * 仅在 moderation_mode 为 sync/strict 时调用。
 */
export function syncRejectReason(result: ModerationResult, mode: ModerationMode): string | null {
  if (mode === 'async') return null;
  if (result.label === 'block') return `图片未通过内容审核${result.detail ? `：${result.detail}` : ''}`;
  if (mode === 'strict' && result.label === 'review') {
    return `图片命中疑似违规内容，已被拒绝${result.detail ? `：${result.detail}` : ''}`;
  }
  return null;
}

export async function moderateImage(
  buf: Buffer,
  filename: string,
): Promise<ModerationResult> {
  const { driver, config } = await driverConfig();
  const thresholds = {
    block: Math.min(100, Math.max(1, Number(config.moderation_block_score) || 85)),
    review: Math.min(99, Math.max(1, Number(config.moderation_review_score) || 60)),
  };

  try {
    if (driver === 'aliyun') {
      const key = config.moderation_aliyun_key ?? '';
      const secret = config.moderation_aliyun_secret ?? '';
      const region = config.moderation_aliyun_region || 'cn-shanghai';
      if (!key || !secret) throw new Error('未配置阿里云密钥');
      return await aliyunImageModeration(key, secret, region, buf.toString('base64'), thresholds);
    }
    if (driver === 'tencent') {
      const id = config.moderation_tencent_id ?? '';
      const key = config.moderation_tencent_key ?? '';
      if (!id || !key) throw new Error('未配置腾讯云密钥');
      return await tencentImageModeration(id, key, buf.toString('base64'), thresholds);
    }
    if (driver === 'baidu') {
      const key = secretOf(config.moderation_baidu_key ?? '');
      const secret = secretOf(config.moderation_baidu_secret ?? '');
      if (!key || !secret) throw new Error('未配置百度审核密钥');
      return await baiduModeration(key, secret, buf.toString('base64'), thresholds);
    }
    if (driver === 'moderatecontent') {
      const key = secretOf(config.moderation_moderatecontent_key ?? '');
      if (!key) throw new Error('未配置 ModerateContent 密钥');
      return await moderateContentModeration(key, buf.toString('base64'), imageMime(filename), thresholds);
    }
    if (driver === 'nsfw') {
      return await localNsfwModeration(buf, thresholds);
    }
    if (driver === 'ai') {
      return await aiModelModeration(buf, imageMime(filename), thresholds);
    }
    if (driver === 'demo') {
      return demoModeration(filename, buf.length);
    }
  } catch (err) {
    // 云服务异常：降级为送人工审核，不阻塞上传
    return {
      label: 'review',
      score: 0,
      provider: driver,
      detail: `审核服务异常，已转人工：${err instanceof Error ? err.message : '未知错误'}`,
    };
  }

  return { label: 'pass', score: 0, provider: 'none' };
}

/** 审核结果落库：pass→approved；review→pending；block→rejected */
export function applyModerationResult(imageId: number, result: ModerationResult, adminId = 0) {
  const status = result.label === 'pass' ? 'approved' : result.label === 'review' ? 'pending' : 'rejected';
  db.update(images)
    .set({ reviewStatus: status, reviewedBy: adminId, reviewedAt: Date.now() })
    .where(eq(images.id, imageId))
    .run();
  // 违规记录存档：非 pass 的结果写入 moderation_logs，供后台「违规记录」页管理
  if (result.label !== 'pass') {
    db.insert(moderationLogs)
      .values({
        imageId,
        label: result.label,
        score: Math.round(result.score),
        provider: result.provider,
        detail: (result.detail || '').slice(0, 500),
        action: status,
        createdAt: Date.now(),
      })
      .run();
  }
  return status;
}

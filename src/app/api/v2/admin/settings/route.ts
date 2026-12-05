import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { roleGroups } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { encryptJSON } from '@/lib/crypto';
import { logAction } from '@/lib/audit';
import { prepareGuest } from '@/lib/guest';
import {
  DEFAULT_WATERMARK,
  getAllSettings,
  setSettings,
  type WatermarkPosition,
} from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POSITIONS: WatermarkPosition[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'center',
  'tile',
];

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);

  const map = await getAllSettings();
  return apiOk(redactMail(map));
}

/** 密码密文不下发前端，只告诉它「是否已设置」 */
function redactMail(map: Record<string, string>) {
  const {
    smtp_pass,
    oauth_github_secret,
    oauth_qq_secret,
    oauth_oidc_secret,
    mailgun_key,
    postmark_key,
    ses_key,
    ses_secret,
    moderation_aliyun_secret,
    moderation_tencent_key,
    ai_api_key,
    moderation_baidu_key,
    moderation_baidu_secret,
    moderation_moderatecontent_key,
    oauth_agg_key,
    oauth_agg_secret,
    payment_paypal_secret,
    payment_wechat_key,
    payment_unionpay_key,
    ...rest
  } = map;
  return {
    ...rest,
    ai_api_key_set: ai_api_key ? '1' : '0',
    moderation_baidu_key_set: moderation_baidu_key ? '1' : '0',
    moderation_baidu_secret_set: moderation_baidu_secret ? '1' : '0',
    moderation_moderatecontent_key_set: moderation_moderatecontent_key ? '1' : '0',
    oauth_agg_key_set: oauth_agg_key ? '1' : '0',
    oauth_agg_secret_set: oauth_agg_secret ? '1' : '0',
    smtp_pass_set: smtp_pass ? '1' : '0',
    oauth_github_secret_set: oauth_github_secret ? '1' : '0',
    oauth_qq_secret_set: oauth_qq_secret ? '1' : '0',
    oauth_oidc_secret_set: oauth_oidc_secret ? '1' : '0',
    mailgun_key_set: mailgun_key ? '1' : '0',
    postmark_key_set: postmark_key ? '1' : '0',
    ses_key_set: ses_key ? '1' : '0',
    ses_secret_set: ses_secret ? '1' : '0',
    moderation_aliyun_secret_set: moderation_aliyun_secret ? '1' : '0',
    moderation_tencent_key_set: moderation_tencent_key ? '1' : '0',
  };
}

export async function PUT(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Record<string, string> = {};

  if (body.site_name !== undefined) {
    const name = String(body.site_name).trim();
    if (!name) return apiError('站点名称不能为空', 422);
    patch.site_name = name.slice(0, 60);
  }
  if (body.site_description !== undefined) patch.site_description = String(body.site_description).slice(0, 200);
  if (body.cdn_domain !== undefined) {
    const d = String(body.cdn_domain).trim().replace(/\/+$/, '');
    if (d && !/^https?:\/\//i.test(d)) return apiError('CDN 域名需以 http:// 或 https:// 开头', 422);
    patch.cdn_domain = d;
  }
  if (body.link_params !== undefined) patch.link_params = String(body.link_params).trim().slice(0, 200);
  if (body.theme_pack !== undefined) {
    const t = String(body.theme_pack);
    patch.theme_pack = ['default', 'classic', 'midnight', 'sakura', 'forest', 'ocean', 'mono', 'sunset'].includes(t) ? t : 'default';
  }
  /* 注册策略 */
  if (body.single_user_mode !== undefined) patch.single_user_mode = body.single_user_mode ? '1' : '0';
  if (body.invite_enabled !== undefined) patch.invite_enabled = body.invite_enabled ? '1' : '0';
  if (body.email_domain_blacklist !== undefined) {
    patch.email_domain_blacklist = String(body.email_domain_blacklist).toLowerCase().slice(0, 500);
  }

  // 社会化登录：secret 留空表示沿用已保存的值
  for (const p of ['github', 'qq', 'oidc'] as const) {
    if (body[`oauth_${p}_enabled`] !== undefined) patch[`oauth_${p}_enabled`] = body[`oauth_${p}_enabled`] ? '1' : '0';
    if (body[`oauth_${p}_id`] !== undefined) patch[`oauth_${p}_id`] = String(body[`oauth_${p}_id`]).trim();
    const secret = body[`oauth_${p}_secret`];
    if (typeof secret === 'string' && secret.trim()) patch[`oauth_${p}_secret`] = secret.trim();
  }
  if (body.oauth_oidc_issuer !== undefined) patch.oauth_oidc_issuer = String(body.oauth_oidc_issuer).trim();
  if (body.oauth_agg_enabled !== undefined) patch.oauth_agg_enabled = body.oauth_agg_enabled ? '1' : '0';
  if (body.oauth_agg_gateway !== undefined) patch.oauth_agg_gateway = String(body.oauth_agg_gateway).trim().slice(0, 200);
  if (body.oauth_agg_platform !== undefined) patch.oauth_agg_platform = ['weixin', 'alipay', 'weibo', 'qq'].includes(String(body.oauth_agg_platform)) ? String(body.oauth_agg_platform) : 'weixin';
  if (body.oauth_agg_id !== undefined) patch.oauth_agg_id = String(body.oauth_agg_id).trim().slice(0, 120);
  if (typeof body.oauth_agg_secret === 'string' && body.oauth_agg_secret.trim()) patch.oauth_agg_secret = encryptJSON({ secret: body.oauth_agg_secret.trim() });

  /* AI 服务（标签 / 描述 / 润色 / AI 审核） */
  const aiProviders = ['openai', 'dashscope', 'doubao', 'kimi', 'deepseek', 'zhipu', 'qianfan', 'hunyuan', 'spark', 'stepfun', 'minimax', 'baichuan', 'yi01', 'mistral', 'groq', 'openrouter', 'siliconflow', 'ollama', 'gemini', 'custom'];
  if (body.ai_provider !== undefined) patch.ai_provider = aiProviders.includes(String(body.ai_provider)) ? String(body.ai_provider) : 'openai';
  for (const key of ['ai_base_url', 'ai_model', 'ai_vision_model', 'ai_image_model'] as const) {
    if (body[key] !== undefined) patch[key] = String(body[key]).trim().slice(0, 200);
  }
  if (body.ai_demo !== undefined) patch.ai_demo = body.ai_demo ? '1' : '0';
  if (typeof body.ai_api_key === 'string' && body.ai_api_key.trim()) {
    patch.ai_api_key = encryptJSON({ secret: body.ai_api_key.trim() });
  }

  /* AI 鉴黄（内容安全） */
  if (body.moderation_driver !== undefined) {
    const drv = String(body.moderation_driver);
    patch.moderation_driver = ['none', 'aliyun', 'tencent', 'baidu', 'moderatecontent', 'nsfw', 'ai', 'demo'].includes(drv) ? drv : 'none';
  }
  if (body.moderation_mode !== undefined) {
    const m = String(body.moderation_mode);
    patch.moderation_mode = ['async', 'sync', 'strict'].includes(m) ? m : 'async';
  }
  for (const key of ['moderation_baidu_key', 'moderation_baidu_secret', 'moderation_moderatecontent_key'] as const) {
    if (typeof body[key] === 'string' && body[key].trim()) patch[key] = encryptJSON({ secret: body[key].trim() });
  }
  if (body.moderation_review_score !== undefined) patch.moderation_review_score = String(Math.min(99, Math.max(1, Number(body.moderation_review_score) || 60)));
  if (body.moderation_block_score !== undefined) patch.moderation_block_score = String(Math.min(100, Math.max(2, Number(body.moderation_block_score) || 85)));
  if (typeof body.moderation_aliyun_key === 'string' && body.moderation_aliyun_key.trim()) patch.moderation_aliyun_key = body.moderation_aliyun_key.trim();
  if (typeof body.moderation_aliyun_secret === 'string' && body.moderation_aliyun_secret.trim()) patch.moderation_aliyun_secret = body.moderation_aliyun_secret.trim();
  if (body.moderation_aliyun_region !== undefined) patch.moderation_aliyun_region = String(body.moderation_aliyun_region).trim() || 'cn-shanghai';
  if (typeof body.moderation_tencent_id === 'string' && body.moderation_tencent_id.trim()) patch.moderation_tencent_id = body.moderation_tencent_id.trim();
  if (typeof body.moderation_tencent_key === 'string' && body.moderation_tencent_key.trim()) patch.moderation_tencent_key = body.moderation_tencent_key.trim();

  // 短信服务
  if (body.sms_enabled !== undefined) patch.sms_enabled = body.sms_enabled ? '1' : '0';
  if (body.sms_driver !== undefined) patch.sms_driver = String(body.sms_driver).trim().slice(0, 40);
  if (body.sms_drivers !== undefined) patch.sms_drivers = String(body.sms_drivers).trim().slice(0, 100);
  const smsKeys = [
    'sms_aliyun_ak', 'sms_aliyun_sk', 'sms_tencent_sid', 'sms_tencent_key',
    'sms_aliyun_sign', 'sms_aliyun_template', 'sms_tencent_app_id', 'sms_tencent_sign', 'sms_tencent_template',
    'sms_yunpian_key', 'sms_yunpian_sign', 'sms_luosimao_key', 'sms_luosimao_sign',
    'sms_smsbao_user', 'sms_smsbao_password', 'sms_smsbao_sign',
    'sms_twilio_sid', 'sms_twilio_token', 'sms_twilio_from', 'sms_twilio_sign',
    'sms_huawei_endpoint', 'sms_huawei_ak', 'sms_huawei_sk', 'sms_huawei_sign', 'sms_huawei_template',
    'sms_baidu_endpoint', 'sms_baidu_ak', 'sms_baidu_sk', 'sms_baidu_sign', 'sms_baidu_template',
    'sms_ucloud_endpoint', 'sms_ucloud_ak', 'sms_ucloud_sk', 'sms_ucloud_sign', 'sms_ucloud_template',
    'sms_jdcloud_endpoint', 'sms_jdcloud_ak', 'sms_jdcloud_sk', 'sms_jdcloud_sign', 'sms_jdcloud_template',
    'sms_volc_endpoint', 'sms_volc_ak', 'sms_volc_sk', 'sms_volc_sign', 'sms_volc_template',
    'sms_submail_endpoint', 'sms_submail_ak', 'sms_submail_sk', 'sms_submail_sign', 'sms_submail_template',
    // 国际协议
    'sms_vonage_key', 'sms_vonage_secret', 'sms_vonage_from', 'sms_vonage_sign',
    'sms_messagebird_key', 'sms_messagebird_from', 'sms_messagebird_sign',
    'sms_infobip_key', 'sms_infobip_endpoint', 'sms_infobip_sign',
    'sms_aws_region', 'sms_aws_ak', 'sms_aws_sk', 'sms_aws_sign',
    // 通用网关扩充（七牛/网易云信/容联云/SendCloud/凌通/讯飞/聚合/网易/阿里国际/腾讯国际/三大运营商/自定义）
    ...['qiniu', 'wangsu', 'ronglian', 'sendcloud', 'lintong', 'kedo', 'yunxin', 'juhe', 'smsbao2', 'netease', 'aliyunintl', 'tencentintl', 'cmcc', 'unicom', 'telecom', 'custom']
      .flatMap((d) => [`sms_${d}_endpoint`, `sms_${d}_ak`, `sms_${d}_sk`, `sms_${d}_sign`, `sms_${d}_template`]),
  ] as const;
  for (const key of smsKeys) {
    if (body[key] !== undefined && String(body[key]).trim()) patch[key] = String(body[key]).trim().slice(0, 300);
  }

  // 支付渠道
  if (body.payment_epay_url !== undefined) patch.payment_epay_url = String(body.payment_epay_url).trim().slice(0, 200);
  if (body.payment_epay_pid !== undefined) patch.payment_epay_pid = String(body.payment_epay_pid).trim().slice(0, 64);
  if (body.payment_epay_type !== undefined) patch.payment_epay_type = ['alipay', 'wxpay', 'qqpay'].includes(String(body.payment_epay_type)) ? String(body.payment_epay_type) : 'alipay';
  if (typeof body.payment_epay_key === 'string' && body.payment_epay_key.trim()) patch.payment_epay_key = encryptJSON({ secret: body.payment_epay_key.trim() });
  if (body.payment_alipay_app_id !== undefined) patch.payment_alipay_app_id = String(body.payment_alipay_app_id).trim().slice(0, 64);
  if (body.payment_alipay_public_key !== undefined) patch.payment_alipay_public_key = String(body.payment_alipay_public_key).trim().slice(0, 2000);
  if (typeof body.payment_alipay_private_key === 'string' && body.payment_alipay_private_key.trim()) patch.payment_alipay_private_key = encryptJSON({ secret: body.payment_alipay_private_key.trim() });
  if (typeof body.payment_stripe_secret === 'string' && body.payment_stripe_secret.trim()) patch.payment_stripe_secret = encryptJSON({ secret: body.payment_stripe_secret.trim() });
  if (body.payment_stripe_webhook_secret !== undefined) patch.payment_stripe_webhook_secret = String(body.payment_stripe_webhook_secret).trim().slice(0, 120);
  // PayPal / 微信 / 银联
  for (const key of ['payment_paypal_client_id', 'payment_paypal_mode', 'payment_wechat_mch_id', 'payment_wechat_serial', 'payment_wechat_app_id', 'payment_wechat_api_key', 'payment_wechat_platform_certificate', 'payment_unionpay_mch_id', 'payment_unionpay_public_key', 'payment_unionpay_sandbox'] as const) {
    if (body[key] !== undefined) patch[key] = String(body[key]).trim().slice(0, 4000);
  }
  for (const key of ['payment_paypal_secret', 'payment_wechat_private_key', 'payment_unionpay_private_key'] as const) {
    if (typeof body[key] === 'string' && body[key].trim()) patch[key] = encryptJSON({ secret: body[key].trim() });
  }
  if (body.allow_register !== undefined) patch.allow_register = body.allow_register ? '1' : '0';
  if (body.default_role_group !== undefined) {
    patch.default_role_group = String(Math.max(1, Number(body.default_role_group) || 1));
  }
  if (body.guest_upload !== undefined) patch.guest_upload = body.guest_upload ? '1' : '0';
  if (body.guest_captcha !== undefined) patch.guest_captcha = body.guest_captcha ? '1' : '0';
  if (body.guest_gallery !== undefined) patch.guest_gallery = body.guest_gallery ? '1' : '0';
  if (body.explore_enabled !== undefined) patch.explore_enabled = body.explore_enabled ? '1' : '0';
  if (body.home_showcase !== undefined) patch.home_showcase = body.home_showcase ? '1' : '0';
  if (body.guest_group_id !== undefined) {
    const id = Number(body.guest_group_id) || 0;
    if (id > 0) {
      const [group] = await db.select().from(roleGroups).where(eq(roleGroups.id, id)).limit(1);
      if (!group) return apiError('指定的游客角色组不存在', 422);
    }
    patch.guest_group_id = String(id);
  }

  if (body.email_verify !== undefined) patch.email_verify = body.email_verify ? '1' : '0';
  if (body.smtp_host !== undefined) patch.smtp_host = String(body.smtp_host).trim().slice(0, 160);
  if (body.smtp_port !== undefined) {
    patch.smtp_port = String(Math.min(65535, Math.max(1, Number(body.smtp_port) || 465)));
  }
  if (body.smtp_user !== undefined) patch.smtp_user = String(body.smtp_user).trim().slice(0, 160);
  if (body.smtp_pass !== undefined) {
    const pass = String(body.smtp_pass);
    // 留空表示不修改；否则整体加密后落库
    if (pass) patch.smtp_pass = encryptJSON({ secret: pass });
  }
  if (body.smtp_secure !== undefined) patch.smtp_secure = body.smtp_secure ? '1' : '0';
  if (body.mail_from !== undefined) patch.mail_from = String(body.mail_from).trim().slice(0, 160);
  if (body.mail_from_name !== undefined) patch.mail_from_name = String(body.mail_from_name).trim().slice(0, 60);

  // 邮件多驱动：按顺序尝试，失败自动切换
  if (body.mail_drivers !== undefined) {
    const list = Array.isArray(body.mail_drivers)
      ? body.mail_drivers.filter((d) => ['smtp', 'mailgun', 'postmark', 'ses'].includes(String(d)))
      : ['smtp'];
    patch.mail_drivers = JSON.stringify(list.length ? list : ['smtp']);
  }
  const mailPlain = ['mailgun_domain', 'mailgun_from', 'postmark_from', 'ses_region', 'ses_from'] as const;
  for (const key of mailPlain) {
    if (body[key] !== undefined) patch[key] = String(body[key]).trim().slice(0, 200);
  }
  const mailSecrets = ['mailgun_key', 'postmark_key', 'ses_key', 'ses_secret'] as const;
  for (const key of mailSecrets) {
    const val = body[key];
    if (typeof val === 'string' && val.trim()) patch[key] = encryptJSON({ secret: val.trim() });
  }

  if (body.anti_hotlink !== undefined) {
    const raw = body.anti_hotlink as Record<string, unknown>;
    const domains = Array.isArray(raw.domains)
      ? raw.domains.map((d) => String(d).trim().toLowerCase()).filter(Boolean).slice(0, 50)
      : [];
    patch.anti_hotlink = JSON.stringify({
      enabled: !!raw.enabled,
      allowEmpty: raw.allowEmpty !== false,
      domains,
    });
  }

  if (body.watermark !== undefined) {
    const raw = body.watermark as Record<string, unknown>;
    const position = POSITIONS.includes(raw.position as WatermarkPosition)
      ? (raw.position as WatermarkPosition)
      : DEFAULT_WATERMARK.position;
    patch.watermark = JSON.stringify({
      enabled: !!raw.enabled,
      type: raw.type === 'image' ? 'image' : 'text',
      text: String(raw.text ?? '').slice(0, 100),
      image: String(raw.image ?? '').slice(0, 300),
      position,
      opacity: Math.min(100, Math.max(0, Number(raw.opacity) || 0)),
      scale: Math.min(40, Math.max(1, Number(raw.scale) || 4)),
      margin: Math.min(200, Math.max(0, Number(raw.margin) || 0)),
      color: /^#[0-9a-fA-F]{6}$/.test(String(raw.color)) ? String(raw.color) : DEFAULT_WATERMARK.color,
    });
  }

  if (body.site_notice !== undefined) {
    const raw = body.site_notice as Record<string, unknown>;
    const level = ['info', 'warn', 'success'].includes(String(raw.level)) ? String(raw.level) : 'info';
    patch.site_notice = JSON.stringify({
      enabled: !!raw.enabled,
      text: String(raw.text ?? '').slice(0, 300),
      level,
      link: String(raw.link ?? '').slice(0, 300),
      linkText: String(raw.linkText ?? '').slice(0, 30),
    });
  }

  if (body.appearance !== undefined) {
    const raw = body.appearance as Record<string, unknown>;
    const accent = String(raw.accent ?? '').trim();
    const links = Array.isArray(raw.footerLinks) ? raw.footerLinks : [];
    const pr = (raw.palette ?? {}) as Record<string, unknown>;
    const hex = (v: unknown) => (/^#[0-9a-fA-F]{6}$/.test(String(v ?? '').trim()) ? String(v).trim() : '');
    const palette = {
      canvas: hex(pr.canvas), surface: hex(pr.surface), ink: hex(pr.ink),
      inkSoft: hex(pr.inkSoft), muted: hex(pr.muted), line: hex(pr.line),
      accent: hex(pr.accent), danger: hex(pr.danger),
      radius: /^\d{1,3}px$/.test(String(pr.radius ?? '').trim()) ? String(pr.radius).trim() : '',
      font: String(pr.font ?? '').trim().slice(0, 300),
    };
    patch.appearance = JSON.stringify({
      logoUrl: String(raw.logoUrl ?? '').slice(0, 500),
      faviconUrl: String(raw.faviconUrl ?? '').slice(0, 500),
      accent: /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '',
      palette,
      icp: String(raw.icp ?? '').slice(0, 80),
      footerLinks: links
        .slice(0, 6)
        .map((l) => {
          const item = l as Record<string, unknown>;
          return { label: String(item.label ?? '').slice(0, 20), url: String(item.url ?? '').slice(0, 300) };
        })
        .filter((l) => l.label && /^https?:\/\//.test(l.url)),
      customCss: String(raw.customCss ?? '').slice(0, 8000),
    });
  }

  if (Object.keys(patch).length === 0) return apiError('没有需要更新的设置', 422);

  await setSettings(patch);
  try {
    const { invalidateModerationCache } = await import('@/lib/moderation');
    invalidateModerationCache();
  } catch { /* ignore */ }
  if (patch.cdn_domain !== undefined || patch.link_params !== undefined) {
    const { invalidateLinkConfig } = await import('@/lib/link-config');
    invalidateLinkConfig();
  }

  // 首次开启游客上传时，准备「游客」角色组与访客账号，避免用户开完还不能传
  if (patch.guest_upload === '1') {
    try {
      await prepareGuest();
    } catch (err) {
      console.error('[settings] 初始化游客角色组失败', err);
    }
  }

  logAction({ userId: auth.user.id, action: 'admin.settings', target: Object.keys(patch).join(','), req });

  const map = await getAllSettings();
  return apiOk(redactMail(map));
}

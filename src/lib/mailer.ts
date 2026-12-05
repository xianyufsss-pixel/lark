import nodemailer, { type Transporter } from 'nodemailer';
import { getAllSettings } from './settings';
import { decryptJSON } from './crypto';

export type MailConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  fromName: string;
};

/** 从系统设置读取 SMTP 配置；密码用 AES-256-GCM 解密 */
export async function getMailConfig(): Promise<MailConfig> {
  const map = await getAllSettings();
  let pass = '';
  if (map.smtp_pass) {
    try {
      pass = decryptJSON<{ secret?: string }>(map.smtp_pass).secret ?? '';
    } catch {
      pass = '';
    }
  }
  return {
    host: (map.smtp_host || '').trim(),
    port: Number(map.smtp_port) || 465,
    secure: map.smtp_secure !== '0',
    user: (map.smtp_user || '').trim(),
    pass,
    from: (map.mail_from || map.smtp_user || '').trim(),
    fromName: (map.mail_from_name || '云雀图床').trim(),
  };
}

export async function isMailReady() {
  const map = await getAllSettings();
  let drivers: string[] = ['smtp'];
  try {
    const parsed = JSON.parse(map.mail_drivers || '["smtp"]');
    if (Array.isArray(parsed) && parsed.length) drivers = parsed;
  } catch {
    /* 用默认 */
  }
  for (const d of drivers) {
    if (d === 'smtp') {
      const c = await getMailConfig();
      if (c.host && c.from) return true;
    } else if (d === 'mailgun') {
      if (map.mailgun_domain && map.mailgun_key && map.mailgun_from) return true;
    } else if (d === 'postmark') {
      if (map.postmark_key && map.postmark_from) return true;
    } else if (d === 'ses') {
      if (map.ses_region && map.ses_key && map.ses_secret && map.ses_from) return true;
    }
  }
  return false;
}

let cached: { key: string; transporter: Transporter } | null = null;

function transporterFor(c: MailConfig): Transporter {
  const key = `${c.host}:${c.port}:${c.secure}:${c.user}`;
  if (cached?.key === key) return cached.transporter;
  const transporter = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: c.user ? { user: c.user, pass: c.pass } : undefined,
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 20_000,
  });
  cached = { key, transporter };
  return transporter;
}

type MailDriver = 'smtp' | 'mailgun' | 'postmark' | 'ses';

function secretOf(raw: string): string {
  if (!raw) return '';
  try {
    return decryptJSON<{ secret?: string }>(raw).secret ?? '';
  } catch {
    return '';
  }
}

/** 各驱动依次尝试，前一个失败自动切下一个；全部失败才抛错 */
export async function sendMail(to: string, subject: string, html: string) {
  const map = await getAllSettings();
  let drivers: MailDriver[] = ['smtp'];
  try {
    const parsed = JSON.parse(map.mail_drivers || '["smtp"]');
    if (Array.isArray(parsed) && parsed.length) drivers = parsed.filter((d) =>
      ['smtp', 'mailgun', 'postmark', 'ses'].includes(d),
    );
  } catch {
    /* 用默认 */
  }

  let lastErr: unknown = null;
  for (const driver of drivers) {
    try {
      if (driver === 'smtp') {
        const c = await getMailConfig();
        if (!c.host || !c.from) throw new Error('SMTP 未配置');
        const t = transporterFor(c);
        return await t.sendMail({
          from: c.fromName ? `"${c.fromName}" <${c.from}>` : c.from,
          to,
          subject,
          html,
        });
      }
      if (driver === 'mailgun') {
        const domain = (map.mailgun_domain || '').trim();
        const key = secretOf(map.mailgun_key);
        const from = (map.mailgun_from || '').trim();
        if (!domain || !key || !from) throw new Error('Mailgun 未配置');
        const body = new URLSearchParams({ from, to, subject, html });
        const res = await fetch(`https://api.mailgun.net/v3/${domain}/messages`, {
          method: 'POST',
          headers: { Authorization: `Basic ${Buffer.from(`api:${key}`).toString('base64')}` },
          body,
        });
        if (!res.ok) throw new Error(`Mailgun ${res.status}: ${await res.text()}`);
        return await res.json();
      }
      if (driver === 'postmark') {
        const key = secretOf(map.postmark_key);
        const from = (map.postmark_from || '').trim();
        if (!key || !from) throw new Error('Postmark 未配置');
        const res = await fetch('https://api.postmarkapp.com/email', {
          method: 'POST',
          headers: { 'X-Postmark-Server-Token': key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ From: from, To: to, Subject: subject, HtmlBody: html }),
        });
        if (!res.ok) throw new Error(`Postmark ${res.status}: ${await res.text()}`);
        return await res.json();
      }
      if (driver === 'ses') {
        const region = (map.ses_region || '').trim();
        const key = secretOf(map.ses_key);
        const secret = secretOf(map.ses_secret);
        const from = (map.ses_from || '').trim();
        if (!region || !key || !secret || !from) throw new Error('SES 未配置');
        // 用 AWS SigV4 签名调用 SES SendEmail
        const { sesSendEmail } = await import('./ses');
        return await sesSendEmail({ region, key, secret, from, to, subject, html });
      }
    } catch (err) {
      lastErr = err;
      console.warn(`[mail] 驱动 ${driver} 发送失败，尝试下一个:`, err);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('所有邮件驱动均发送失败');
}

const SHELL = (title: string, body: string, siteName: string) => `
<div style="margin:0;padding:32px 0;background:#f5f4f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e8e5dc;">
    <div style="padding:22px 28px;border-bottom:1px solid #f0ede5;">
      <div style="font-size:14px;font-weight:600;color:#17171c;letter-spacing:-0.01em;">${siteName}</div>
    </div>
    <div style="padding:28px;">
      <h1 style="margin:0 0 14px;font-size:18px;font-weight:600;color:#17171c;">${title}</h1>
      <div style="font-size:13.5px;line-height:1.85;color:#5a5750;">${body}</div>
    </div>
    <div style="padding:16px 28px;border-top:1px solid #f0ede5;font-size:11px;color:#9a968c;">
      这是一封系统邮件，请勿直接回复。
    </div>
  </div>
</div>`;

export function resetMail(siteName: string, link: string, minutes: number) {
  return SHELL(
    '重置密码',
    `<p style="margin:0 0 16px;">有人请求重置你在 ${siteName} 的密码。点击下面的按钮设置新密码，链接 ${minutes} 分钟内有效。</p>
     <p style="margin:0 0 20px;"><a href="${link}" style="display:inline-block;background:#4b46e0;color:#fff;text-decoration:none;padding:10px 20px;border-radius:9px;font-size:13px;">设置新密码</a></p>
     <p style="margin:0;font-size:12px;color:#9a968c;">如果按钮无法点击，复制这个地址到浏览器：<br/><span style="word-break:break-all;">${link}</span></p>
     <p style="margin:16px 0 0;font-size:12px;color:#9a968c;">如果不是你本人操作，忽略这封邮件即可，密码不会改变。</p>`,
    siteName,
  );
}

export function codeMail(siteName: string, code: string, minutes: number) {
  return SHELL(
    '邮箱验证码',
    `<p style="margin:0 0 18px;">你的验证码是：</p>
     <p style="margin:0 0 18px;font-size:30px;font-weight:600;letter-spacing:8px;color:#17171c;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${code}</p>
     <p style="margin:0;font-size:12px;color:#9a968c;">${minutes} 分钟内有效。若非本人操作，请忽略。</p>`,
    siteName,
  );
}

export function testMail(siteName: string) {
  return SHELL(
    '邮件配置可用',
    `<p style="margin:0;">这封邮件说明 ${siteName} 的 SMTP 配置已经生效，之后的验证码与找回密码邮件都能正常发出。</p>`,
    siteName,
  );
}

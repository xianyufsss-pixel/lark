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
  const c = await getMailConfig();
  return Boolean(c.host && c.from);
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

export async function sendMail(to: string, subject: string, html: string) {
  const c = await getMailConfig();
  if (!c.host || !c.from) throw new Error('未配置 SMTP，请到「系统设置 → 邮件」填写发信服务器');
  const t = transporterFor(c);
  return t.sendMail({
    from: c.fromName ? `"${c.fromName}" <${c.from}>` : c.from,
    to,
    subject,
    html,
  });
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

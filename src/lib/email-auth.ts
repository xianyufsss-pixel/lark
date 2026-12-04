import { createHash, randomBytes, randomInt } from 'node:crypto';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from './db';
import { emailTokens } from './db/schema';
import { sendMail, resetMail, codeMail } from './mailer';
import { getSiteConfig } from './settings';

export const RESET_TTL = 30 * 60_000;
export const CODE_TTL = 10 * 60_000;

const hash = (s: string) => createHash('sha256').update(s).digest('hex');

export function makeToken() {
  return randomBytes(32).toString('hex');
}

export function makeCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** 生成找回密码链接并发送；调用方负责判断用户是否存在（防枚举） */
export async function sendResetMail(userId: number, email: string, origin: string) {
  const site = await getSiteConfig();
  const raw = makeToken();
  const now = Date.now();

  // 同一用户只保留最新的重置凭据，避免旧链接长期可用
  db.delete(emailTokens)
    .where(and(eq(emailTokens.userId, userId), eq(emailTokens.type, 'reset')))
    .run();

  db.insert(emailTokens)
    .values({
      userId,
      email,
      type: 'reset',
      tokenHash: hash(raw),
      expiresAt: now + RESET_TTL,
      createdAt: now,
    })
    .run();

  const link = `${origin}/reset-password?token=${raw}`;
  await sendMail(email, `重置 ${site.siteName} 的密码`, resetMail(site.siteName, link, 30));
  return { expires_in: RESET_TTL / 1000 };
}

/** 校验并消费重置令牌，返回 userId */
export async function consumeResetToken(raw: string) {
  const now = Date.now();
  const [row] = await db
    .select()
    .from(emailTokens)
    .where(
      and(
        eq(emailTokens.tokenHash, hash(raw)),
        eq(emailTokens.type, 'reset'),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, now),
      ),
    )
    .limit(1);

  if (!row) return null;
  db.update(emailTokens).set({ usedAt: now }).where(eq(emailTokens.id, row.id)).run();
  return row.userId;
}

/** 发送 6 位验证码，用于注册或更换邮箱 */
export async function sendCode(email: string, purpose: 'register' | 'change') {
  const site = await getSiteConfig();
  const now = Date.now();
  const code = makeCode();

  db.delete(emailTokens)
    .where(and(eq(emailTokens.email, email), eq(emailTokens.type, 'verify'), isNull(emailTokens.usedAt)))
    .run();

  db.insert(emailTokens)
    .values({
      userId: 0,
      email,
      type: 'verify',
      tokenHash: hash(code),
      code,
      expiresAt: now + CODE_TTL,
      createdAt: now,
    })
    .run();

  await sendMail(
    email,
    `${site.siteName} 验证码 ${code}`,
    codeMail(site.siteName, code, CODE_TTL / 60_000),
  );
  return { expires_in: CODE_TTL / 1000 };
}

/** 校验验证码；成功即标记已用 */
export async function consumeCode(email: string, code: string) {
  const now = Date.now();
  const [row] = await db
    .select()
    .from(emailTokens)
    .where(
      and(
        eq(emailTokens.email, email),
        eq(emailTokens.type, 'verify'),
        eq(emailTokens.tokenHash, hash(code.trim())),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, now),
      ),
    )
    .orderBy(desc(emailTokens.id))
    .limit(1);

  if (!row) return false;
  db.update(emailTokens).set({ usedAt: now }).where(eq(emailTokens.id, row.id)).run();
  return true;
}

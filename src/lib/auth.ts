import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { and, eq, gt, isNull, or } from 'drizzle-orm';
import { db } from './db';
import { tokens, users, type User } from './db/schema';
import { sha256, signSession, verifySession } from './crypto';

export const SESSION_COOKIE = 'lark_session';
export const SESSION_TTL = 30 * 24 * 60 * 60 * 1000; // 30 天

export type AuthContext = {
  user: User;
  via: 'session' | 'token';
  tokenId?: number;
};

function isActive(user: User) {
  return user.status === 'active';
}

async function userById(id: number): Promise<User | null> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

/** 从 Authorization: Bearer 1|xxx 解析令牌 */
async function userByToken(raw: string): Promise<AuthContext | null> {
  const hash = sha256(raw);
  const now = Date.now();
  const [row] = await db
    .select()
    .from(tokens)
    .where(and(eq(tokens.tokenHash, hash), or(isNull(tokens.expiresAt), gt(tokens.expiresAt, now))))
    .limit(1);
  if (!row) return null;

  const user = await userById(row.userId);
  if (!user || !isActive(user)) return null;

  // 低频更新最后使用时间，失败不影响请求
  db.update(tokens)
    .set({ lastUsedAt: now })
    .where(eq(tokens.id, row.id))
    .run();

  return { user, via: 'token', tokenId: row.id };
}

export async function getAuthFromRequest(req: NextRequest): Promise<AuthContext | null> {
  const header = req.headers.get('authorization');
  if (header?.toLowerCase().startsWith('bearer ')) {
    const ctx = await userByToken(header.slice(7).trim());
    if (ctx) return ctx;
    return null;
  }

  const payload = verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!payload) return null;
  const user = await userById(payload.uid);
  if (!user || !isActive(user)) return null;
  return { user, via: 'session' };
}

/** 服务端组件里读取当前用户 */
export async function getSessionUser(): Promise<User | null> {
  const store = await cookies();
  const payload = verifySession(store.get(SESSION_COOKIE)?.value);
  if (!payload) return null;
  const user = await userById(payload.uid);
  if (!user || !isActive(user)) return null;
  return user;
}

export function createSessionCookie(userId: number) {
  const value = signSession({ uid: userId, exp: Date.now() + SESSION_TTL });
  return {
    name: SESSION_COOKIE,
    value,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL / 1000,
  };
}

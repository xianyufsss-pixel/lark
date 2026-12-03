import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db } from './db';
import { shares, type Share } from './db/schema';
import { getSecret } from './config';
import { randomToken } from './crypto';

export type ShareState = 'ok' | 'disabled' | 'expired' | 'exhausted';

export function newShareToken() {
  // 18 位十六进制，足够短且不可枚举
  return randomToken(9);
}

export function shareState(share: Share): ShareState {
  if (!share.enabled) return 'disabled';
  if (share.expiresAt && share.expiresAt < Date.now()) return 'expired';
  if (share.maxViews > 0 && share.views >= share.maxViews) return 'exhausted';
  return 'ok';
}

export async function findShare(token: string): Promise<Share | null> {
  const [row] = await db.select().from(shares).where(eq(shares.token, token)).limit(1);
  return row ?? null;
}

export function shareCookieName(shareId: number) {
  return `lark_share_${shareId}`;
}

export function shareCookieValue(share: Share) {
  return crypto
    .createHmac('sha256', getSecret())
    .update(`share:${share.id}:${share.password}`)
    .digest('hex');
}

/** 密码分享：校验浏览器是否持有解锁凭据 */
export async function canAccessShare(share: Share): Promise<boolean> {
  if (!share.password) return true;
  const jar = await cookies();
  return jar.get(shareCookieName(share.id))?.value === shareCookieValue(share);
}

export function shareKind(share: Share): 'image' | 'album' | 'invalid' {
  if (share.imageId) return 'image';
  if (share.albumId) return 'album';
  return 'invalid';
}

export function sharePath(share: Share) {
  return `/s/${share.token}`;
}

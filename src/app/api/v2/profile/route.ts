import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { hashPassword, verifyPassword } from '@/lib/crypto';
import { loadProfile } from '@/lib/queries';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  return apiOk(await loadProfile(auth.user));
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    avatar?: string;
    old_password?: string;
    new_password?: string;
  };

  const patch: Record<string, unknown> = {};

  if (body.name !== undefined) {
    const name = body.name.trim();
    if (!name) return apiError('昵称不能为空', 422);
    patch.name = name.slice(0, 40);
  }

  if (body.avatar !== undefined) {
    const avatar = String(body.avatar).trim();
    if (avatar && !/^https?:\/\//i.test(avatar) && !avatar.startsWith('/')) {
      return apiError('头像地址需要是 http(s) 链接或站内路径', 422);
    }
    patch.avatar = avatar ? avatar.slice(0, 500) : null;
  }

  if (body.new_password) {
    if (body.new_password.length < 8) return apiError('新密码至少 8 位', 422);
    if (!body.old_password || !verifyPassword(body.old_password, auth.user.password)) {
      return apiError('当前密码不正确', 403);
    }
    patch.password = hashPassword(body.new_password);
  }

  if (Object.keys(patch).length === 0) return apiError('没有需要更新的内容', 422);

  const [updated] = await db.update(users).set(patch).where(eq(users.id, auth.user.id)).returning();
  return apiOk(await loadProfile(updated));
}

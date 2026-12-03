import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tokens, users } from '@/lib/db/schema';
import { verifyPassword } from '@/lib/crypto';
import { issueToken } from '@/lib/tokens';

export const runtime = 'nodejs';

/**
 * 兰空 v1 的取 token 接口，方便老客户端（PicGo / Typora）直接迁移过来。
 * 请求：POST { email, password }
 * 响应：{ status: true, data: { token } }
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? '';

  if (!email || !password) {
    return NextResponse.json({ status: false, message: '邮箱或密码不能为空', data: null }, { status: 422 });
  }

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !verifyPassword(password, user.password) || user.status !== 'active') {
    return NextResponse.json({ status: false, message: '邮箱或密码不正确', data: null }, { status: 401 });
  }

  const { raw, hash, prefix } = issueToken();
  await db.insert(tokens).values({
    userId: user.id,
    name: 'v1 API',
    tokenHash: hash,
    prefix,
    abilities: '*',
    createdAt: Date.now(),
  });

  return NextResponse.json({ status: true, message: 'success', data: { token: raw } });
}

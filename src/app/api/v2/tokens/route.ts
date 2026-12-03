import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tokens } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { issueToken } from '@/lib/tokens';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const rows = await db
    .select({
      id: tokens.id,
      name: tokens.name,
      prefix: tokens.prefix,
      lastUsedAt: tokens.lastUsedAt,
      expiresAt: tokens.expiresAt,
      createdAt: tokens.createdAt,
    })
    .from(tokens)
    .where(eq(tokens.userId, auth.user.id))
    .orderBy(desc(tokens.createdAt));

  return apiOk({
    data: rows.map((t) => ({
      id: t.id,
      name: t.name,
      prefix: t.prefix,
      last_used_at: t.lastUsedAt,
      expires_at: t.expiresAt,
      created_at: t.createdAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const body = (await req.json().catch(() => ({}))) as { name?: string; expires_in_days?: number };
  const name = body.name?.trim() || '默认令牌';
  const days = Number(body.expires_in_days) || 0;

  const { raw, hash, prefix } = issueToken();

  const [created] = await db
    .insert(tokens)
    .values({
      userId: auth.user.id,
      name: name.slice(0, 60),
      tokenHash: hash,
      prefix,
      abilities: '*',
      expiresAt: days > 0 ? Date.now() + days * 86400_000 : null,
      createdAt: Date.now(),
    })
    .returning();

  // 明文只在这里返回一次
  return apiOk({
    id: created.id,
    name: created.name,
    token: raw,
    expires_at: created.expiresAt,
  });
}

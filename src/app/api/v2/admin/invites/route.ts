import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { inviteCodes } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(len = 10) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return `${out.slice(0, 5)}-${out.slice(5)}`;
}

async function requireAdmin(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  return auth?.user.isAdmin ? auth : null;
}

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return apiError('仅管理员可访问', 403);
  const rows = await db.select().from(inviteCodes).orderBy(desc(inviteCodes.createdAt)).limit(200);
  return apiOk({
    data: rows.map((r) => ({
      id: r.id,
      code: r.code,
      used_by: r.usedBy,
      used_at: r.usedAt,
      expires_at: r.expiresAt,
      enabled: !!r.enabled,
      created_at: r.createdAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth) return apiError('仅管理员可访问', 403);
  const body = (await req.json().catch(() => ({}))) as { count?: number; days?: number };
  const count = Math.min(50, Math.max(1, Number(body.count) || 5));
  const days = Math.max(0, Number(body.days) || 0);

  const created: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const code = randomCode();
    await db.insert(inviteCodes).values({
      code,
      createdBy: auth.user.id,
      expiresAt: days > 0 ? Date.now() + days * 86_400_000 : null,
      createdAt: Date.now(),
    });
    created.push(code);
  }
  return apiOk({ created });
}

export async function DELETE(req: NextRequest) {
  if (!(await requireAdmin(req))) return apiError('仅管理员可访问', 403);
  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少 id', 422);
  await db.delete(inviteCodes).where(eq(inviteCodes.id, id));
  return apiOk({ id, deleted: true });
}

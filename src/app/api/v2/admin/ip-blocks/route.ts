import { NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { ipBlocks } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { clearIpBlockCache } from '@/lib/ipblock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function requireAdmin(req: NextRequest) {
  return getAuthFromRequest(req).then((auth) => (auth?.user.isAdmin ? auth : null));
}

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return apiError('仅管理员可访问', 403);
  const rows = await db.select().from(ipBlocks).orderBy(desc(ipBlocks.createdAt));
  return apiOk({
    data: rows.map((r) => ({ id: r.id, ip: r.ip, reason: r.reason, created_at: r.createdAt })),
  });
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return apiError('仅管理员可访问', 403);
  const body = (await req.json().catch(() => ({}))) as { ip?: string; reason?: string };
  const ip = String(body.ip ?? '').trim();
  if (!ip) return apiError('请填写 IP 或网段', 422);
  const [created] = await db
    .insert(ipBlocks)
    .values({ ip, reason: String(body.reason ?? '').trim().slice(0, 200), createdAt: Date.now() })
    .returning();
  clearIpBlockCache();
  return apiOk({ id: created.id, ip: created.ip });
}

export async function DELETE(req: NextRequest) {
  if (!(await requireAdmin(req))) return apiError('仅管理员可访问', 403);
  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少 id', 422);
  await db.delete(ipBlocks).where(eq(ipBlocks.id, id));
  clearIpBlockCache();
  return apiOk({ id, deleted: true });
}

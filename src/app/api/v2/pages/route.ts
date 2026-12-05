import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { pages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 公开：启用且显示在导航的页面列表 */
export async function GET() {
  const rows = await db
    .select({ slug: pages.slug, title: pages.title })
    .from(pages)
    .where(eq(pages.showInNav, 1));
  return apiOk({ data: rows });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const slug = String(body.slug ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const title = String(body.title ?? '').trim();
  if (!slug || !title) return apiError('请填写路径与标题', 422);
  const now = Date.now();
  const [created] = await db
    .insert(pages)
    .values({
      slug,
      title,
      content: String(body.content ?? ''),
      enabled: body.enabled ? 1 : 0,
      showInNav: body.show_in_nav ? 1 : 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return apiOk({ id: created.id });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = Number(body.id);
  if (!id) return apiError('缺少 id', 422);
  const patch: Record<string, unknown> = { updatedAt: Date.now() };
  for (const [k, col] of Object.entries({ title: 'title', content: 'content', slug: 'slug' })) {
    if (body[k] !== undefined) patch[col] = String(body[k]);
  }
  if (body.enabled !== undefined) patch.enabled = body.enabled ? 1 : 0;
  if (body.show_in_nav !== undefined) patch.showInNav = body.show_in_nav ? 1 : 0;
  await db.update(pages).set(patch).where(eq(pages.id, id));
  return apiOk({ id, updated: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少 id', 422);
  await db.delete(pages).where(eq(pages.id, id));
  return apiOk({ id, deleted: true });
}

import { NextRequest, NextResponse } from 'next/server';
import { listPublicPhotos } from '@/lib/gallery';
import { getSiteConfig } from '@/lib/settings';
import { hit } from '@/lib/limits';
import { apiError, apiOk, clientIp } from '@/lib/utils';
import { getAuthFromRequest } from '@/lib/auth';
import { decorateLikes, voterOf } from '@/lib/social';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const site = await getSiteConfig();
  if (!site.exploreEnabled) return apiError('广场未开启', 404);

  const rate = hit(`explore:${clientIp(req)}`, 120);
  if (!rate.ok) return apiError(`请求过于频繁，请 ${rate.retryAfter} 秒后重试`, 429);

  const sp = req.nextUrl.searchParams;
  const result = await listPublicPhotos({
    page: Number(sp.get('page')) || 1,
    perPage: Number(sp.get('per_page')) || 24,
    q: sp.get('q')?.trim() || undefined,
    sort: sp.get('sort') === 'random' ? 'random' : 'new',
    authorId: Number(sp.get('author')) || undefined,
    tag: sp.get('tag')?.trim() || undefined,
  });

  const auth = await getAuthFromRequest(req);
  const items = await decorateLikes(result.items, voterOf(auth?.user.id, req.headers));

  return NextResponse.json({
    status: 'success',
    message: 'successful',
    data: {
      items,
      total: result.total,
      has_more: result.hasMore,
    },
    time: Math.floor(Date.now() / 1000),
  });
}

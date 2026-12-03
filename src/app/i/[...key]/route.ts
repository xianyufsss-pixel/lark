import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { getDriver } from '@/lib/drivers';
import { cacheControlFor, parseTransform, renderVariant } from '@/lib/imaging';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ key: string[] }> };

function toBody(buf: Buffer): ArrayBuffer {
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return copy.buffer;
}

function encodeFilename(name: string) {
  return encodeURIComponent(name).replace(/['()]/g, escape);
}

async function handle(req: NextRequest, ctx: Ctx, headOnly: boolean) {
  const { key } = await ctx.params;
  const pathname = key.map((seg) => decodeURIComponent(seg)).join('/');

  const [image] = await db
    .select()
    .from(images)
    .where(and(eq(images.pathname, pathname), eq(images.status, 'active')))
    .limit(1);

  if (!image) return new Response('Not Found', { status: 404 });

  // 私有图片需要登录，且只有本人或管理员可看
  if (!image.isPublic) {
    const auth = await getAuthFromRequest(req);
    if (!auth || (auth.user.id !== image.userId && !auth.user.isAdmin)) {
      return new Response('Unauthorized', { status: 401 });
    }
  }

  const etag = `"${image.md5}"`;
  const spec = parseTransform(req.nextUrl.searchParams);

  const headers = new Headers({
    ETag: etag,
    'Cache-Control': cacheControlFor(!!spec),
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `inline; filename*=UTF-8''${encodeFilename(image.filename)}`,
    Vary: 'Accept',
  });

  if (!spec && req.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers });
  }

  const [storage] = await db.select().from(storages).where(eq(storages.id, image.storageId)).limit(1);
  if (!storage) return new Response('Storage missing', { status: 500 });

  try {
    const driver = getDriver(storage);
    const original = await driver.get(image.pathname);

    if (!spec) {
      headers.set('Content-Type', image.mimetype);
      headers.set('Content-Length', String(original.length));
      return new Response(headOnly ? null : toBody(original), { status: 200, headers });
    }

    const variant = await renderVariant(image, original, spec);
    headers.set('Content-Type', variant.contentType);
    headers.set('Content-Length', String(variant.buffer.length));
    headers.set('X-Variant-Cache', variant.cache);
    // 变体地址参数固定，可以长期缓存
    return new Response(headOnly ? null : toBody(variant.buffer), { status: 200, headers });
  } catch (err) {
    console.error('[image] 读取失败', pathname, err);
    return new Response('Internal Error', { status: 500 });
  }
}

export async function GET(req: NextRequest, ctx: Ctx) {
  return handle(req, ctx, false);
}

export async function HEAD(req: NextRequest, ctx: Ctx) {
  return handle(req, ctx, true);
}

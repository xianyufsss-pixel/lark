import { and, eq, isNull } from 'drizzle-orm';
import { db } from './db';
import { images, storages } from './db/schema';
import { getDriver } from './drivers';
import { canAccessShare, findShare, shareState } from './shares';
import { parseTransform, renderVariant } from './imaging';

function toBody(buf: Buffer): ArrayBuffer {
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return copy.buffer;
}

function encodeFilename(name: string) {
  return encodeURIComponent(name).replace(/['()]/g, escape);
}

/**
 * 分享内容的图片出口。
 * 相册分享通过 ?image=id 定位，并校验该图确实属于相册。
 */
export async function serveShareImage(
  req: Request,
  token: string,
  download: boolean,
): Promise<Response> {
  const share = await findShare(token);
  if (!share || shareState(share) !== 'ok') return new Response('Not Found', { status: 404 });
  if (!(await canAccessShare(share))) return new Response('Unauthorized', { status: 401 });

  const url = new URL(req.url);
  let imageId = share.imageId;
  if (!imageId) {
    imageId = Number(url.searchParams.get('image')) || null;
    if (!imageId) return new Response('Bad Request', { status: 400 });
  }

  const where = share.albumId
    ? and(eq(images.id, imageId), eq(images.albumId, share.albumId), isNull(images.deletedAt))
    : and(eq(images.id, imageId), isNull(images.deletedAt));

  const [image] = await db.select().from(images).where(where).limit(1);
  if (!image) return new Response('Not Found', { status: 404 });

  const [storage] = await db.select().from(storages).where(eq(storages.id, image.storageId)).limit(1);
  if (!storage) return new Response('Internal Error', { status: 500 });

  const etag = `"${image.md5}${download ? '-dl' : ''}"`;
  const headers = new Headers({
    ETag: etag,
    'Cache-Control': 'private, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  });

  if (req.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers });
  }

  const spec = download ? null : parseTransform(url.searchParams);

  try {
    const driver = getDriver(storage);
    const original = await driver.get(image.pathname);

    if (spec) {
      const variant = await renderVariant(image, original, spec);
      headers.set('Content-Type', variant.contentType);
      headers.set('Content-Length', String(variant.buffer.length));
      return new Response(toBody(variant.buffer), { status: 200, headers });
    }

    headers.set('Content-Type', image.mimetype);
    headers.set('Content-Length', String(original.length));
    headers.set(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeFilename(image.filename)}`,
    );
    return new Response(toBody(original), { status: 200, headers });
  } catch (err) {
    console.error('[share] 读取失败', token, err);
    return new Response('Internal Error', { status: 500 });
  }
}

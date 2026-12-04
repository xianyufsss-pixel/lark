import { storageUrl } from './drivers';
import type { ImageRow, StorageRow } from './db/schema';

export function absoluteUrl(origin: string, url: string) {
  return url.startsWith('/') ? `${origin}${url}` : url;
}

export function serializeImage(image: ImageRow, storage: StorageRow | null, origin: string) {
  const raw = storage ? storageUrl(storage, image.pathname) : `/i/${image.pathname}`;
  const url = absoluteUrl(origin, raw);

  return {
    id: image.id,
    filename: image.filename,
    pathname: image.pathname,
    mimetype: image.mimetype,
    extension: image.extension,
    size: image.size,
    width: image.width,
    height: image.height,
    md5: image.md5,
    sha1: image.sha1,
    is_public: !!image.isPublic,
    status: image.status,
    album_id: image.albumId,
    created_at: image.createdAt,
    expires_at: image.expiresAt ?? null,
    public_url: url,
    thumb_url: `${url}?p=thumb`,
    links: {
      url,
      markdown: `![${image.filename}](${url})`,
      html: `<img src="${url}" alt="${image.filename}" />`,
      bbcode: `[img]${url}[/img]`,
    },
  };
}

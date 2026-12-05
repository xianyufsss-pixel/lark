import { storageUrl } from './drivers';
import type { ImageRow, StorageRow } from './db/schema';
import { applyLinkConfig } from './link-config';
import { applyGroupDomain } from './group-domains';
import { getImageTags } from './tags';

export function absoluteUrl(origin: string, url: string) {
  return url.startsWith('/') ? `${origin}${url}` : url;
}

export function serializeImage(image: ImageRow, storage: StorageRow | null, origin: string, tagList?: string[]) {
  const raw = storage ? storageUrl(storage, image.pathname) : `/i/${image.pathname}`;
  const base = applyGroupDomain(image.userId, absoluteUrl(origin, raw));
  const url = applyLinkConfig(base);
  const thumb = applyLinkConfig(`${base}${base.includes('?') ? '&' : '?'}p=thumb`);

  return {
    id: image.id,
    filename: image.filename,
    description: image.description || '',
    tags: tagList ?? getImageTags(image.id),
    pathname: image.pathname,
    mimetype: image.mimetype,
    extension: image.extension,
    size: image.size,
    width: image.width,
    height: image.height,
    md5: image.md5,
    sha1: image.sha1,
    is_public: !!image.isPublic,
    review_status: image.reviewStatus,
    reviewed_at: image.reviewedAt ?? null,
    views: image.views,
    original_size: image.originalSize || image.size,
    status: image.status,
    album_id: image.albumId,
    folder_id: image.folderId ?? null,
    exif: image.exif ? JSON.parse(image.exif) : null,
    dominant_color: image.dominantColor || null,
    created_at: image.createdAt,
    expires_at: image.expiresAt ?? null,
    public_url: url,
    thumb_url: thumb,
    links: {
      url,
      markdown: `![${image.filename}](${url})`,
      html: `<img src="${url}" alt="${image.filename}" />`,
      bbcode: `[img]${url}[/img]`,
    },
  };
}

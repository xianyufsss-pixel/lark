import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { storages } from '@/lib/db/schema';
import { albumImages, canAccessAlbum, findPublicAlbum } from '@/lib/albums';
import { serializeImage } from '@/lib/serialize';
import { originFromHeaders, formatBytes } from '@/lib/utils';
import { getSiteConfig } from '@/lib/settings';
import { AlbumUnlock } from '@/components/AlbumUnlock';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const album = await findPublicAlbum(Number(id));
  const site = await getSiteConfig();
  return {
    title: album ? `${album.name} · ${site.siteName}` : site.siteName,
    robots: { index: false, follow: false },
  };
}

export default async function PublicAlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const album = await findPublicAlbum(Number(id));
  if (!album) notFound();

  const allowed = await canAccessAlbum(album);
  if (!allowed) return <AlbumUnlock albumId={album.id} name={album.name} />;

  const rows = await albumImages(album.id);
  const storageIds = [...new Set(rows.map((r) => r.storageId))];
  const storageRows = storageIds.length
    ? await db.select().from(storages).where(inArray(storages.id, storageIds))
    : [];
  const storageMap = new Map(storageRows.map((s) => [s.id, s]));

  const origin = originFromHeaders(await headers());
  const list = rows.map((r) => serializeImage(r, storageMap.get(r.storageId) ?? null, origin));
  const totalSize = rows.reduce((sum, r) => sum + r.size, 0);
  const site = await getSiteConfig();

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="min-w-0">
            <h1 className="truncate text-[17px] font-semibold tracking-tight">{album.name}</h1>
            <p className="mt-0.5 text-[11.5px] text-muted">
              {rows.length} 张 · {formatBytes(totalSize)}
            </p>
          </div>
          {rows.length > 0 && (
            <a href={`/a/${album.id}/download`} className="btn-outline shrink-0">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M8 2.5v7M5.2 7l2.8 2.8L10.8 7M3 12.5h10" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              打包下载
            </a>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-6 sm:px-8">
        {rows.length === 0 ? (
          <p className="py-24 text-center text-[13px] text-muted">这个相册还没有图片</p>
        ) : (
          <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
            {list.map((img) => (
              <a
                key={img.id}
                href={img.public_url}
                target="_blank"
                rel="noreferrer"
                className="group mb-3 block break-inside-avoid overflow-hidden rounded-xl border border-line bg-surface"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.thumb_url}
                  alt={img.filename}
                  loading="lazy"
                  className="w-full transition duration-300 group-hover:scale-[1.015]"
                />
              </a>
            ))}
          </div>
        )}

        <p className="mt-10 text-center text-[11px] text-muted">
          由 {site.siteName} 提供 · 图片版权归上传者所有
        </p>
      </main>
    </div>
  );
}

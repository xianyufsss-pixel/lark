import Link from 'next/link';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { albums, images, shares } from '@/lib/db/schema';
import { canAccessShare, findShare, shareState } from '@/lib/shares';
import { getSiteConfig } from '@/lib/settings';
import { formatBytes } from '@/lib/utils';
import { Logo } from '@/components/Logo';
import { ShareUnlock } from '@/components/ShareUnlock';

export const dynamic = 'force-dynamic';

function Frame({
  siteName,
  children,
  note,
}: {
  siteName: string;
  children: React.ReactNode;
  note?: string;
}) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-[#faf9f6]/80 backdrop-blur">
        <div className="mx-auto flex max-w-[1080px] items-center justify-between px-5 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo className="h-7 w-7" />
            <span className="text-[13.5px] font-semibold tracking-tight">{siteName}</span>
          </Link>
          <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-[10.5px] text-muted">
            分享查看
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-[1080px] px-5 py-8">{children}</main>
      <footer className="pb-10 text-center text-[11px] text-muted">
        {note || `由 ${siteName} 提供分享服务`}
      </footer>
    </div>
  );
}

function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mx-auto mt-20 max-w-[400px] text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f2f0ea] text-muted">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M4 7h16v12H4zM4 7l4-3h8l4 3M9 13h6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h1 className="mt-5 text-[17px] font-semibold">{title}</h1>
      <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{hint}</p>
    </div>
  );
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const site = await getSiteConfig();
  const share = await findShare(token);

  if (!share) {
    return (
      <Frame siteName={site.siteName}>
        <Empty title="分享不存在" hint="链接可能输入有误，或分享者已将其删除。" />
      </Frame>
    );
  }

  const state = shareState(share);
  if (state !== 'ok') {
    const text: Record<string, [string, string]> = {
      disabled: ['分享已关闭', '分享者已停用这个链接。'],
      expired: ['分享已过期', '这个链接的有效期已结束。'],
      exhausted: ['访问次数已用完', '分享者设置了访问上限，链接已自动失效。'],
    };
    const [title, hint] = text[state];
    return (
      <Frame siteName={site.siteName}>
        <Empty title={title} hint={hint} />
      </Frame>
    );
  }

  if (!(await canAccessShare(share))) {
    return (
      <Frame siteName={site.siteName}>
        <ShareUnlock token={token} />
      </Frame>
    );
  }

  // 访问计数：只统计页面打开，图片请求不重复计
  await db
    .update(shares)
    .set({ views: sql`${shares.views} + 1` })
    .where(eq(shares.id, share.id))
    .run();

  if (share.imageId) {
    const [image] = await db
      .select()
      .from(images)
      .where(and(eq(images.id, share.imageId), isNull(images.deletedAt)))
      .limit(1);

    if (!image) {
      return (
        <Frame siteName={site.siteName}>
          <Empty title="内容已被删除" hint="分享者删除了这张图片。" />
        </Frame>
      );
    }

    return (
      <Frame siteName={site.siteName}>
        <div className="card overflow-hidden">
          <div className="flex items-center justify-center bg-[#131316]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/s/${token}/raw`}
              alt={image.filename}
              className="max-h-[68vh] w-auto max-w-full object-contain"
            />
          </div>
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="truncate text-[14px] font-medium">{image.filename}</div>
              <div className="mt-1 text-[11.5px] text-muted">
                {image.width} × {image.height} · {formatBytes(image.size)} · {image.extension.toUpperCase()}
              </div>
            </div>
            <a href={`/s/${token}/download`} className="btn-primary shrink-0">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M8 3v7m0 0L5.5 7.5M8 10l2.5-2.5M3.5 11.5v1h9v-1" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              下载原图
            </a>
          </div>
        </div>
      </Frame>
    );
  }

  const albumId = share.albumId ?? 0;
  const [album] = await db.select().from(albums).where(eq(albums.id, albumId)).limit(1);
  if (!album) {
    return (
      <Frame siteName={site.siteName}>
        <Empty title="相册已被删除" hint="分享者删除了这个相册。" />
      </Frame>
    );
  }

  const list = await db
    .select()
    .from(images)
    .where(and(eq(images.albumId, albumId), isNull(images.deletedAt), eq(images.status, 'active')))
    .orderBy(desc(images.createdAt));

  return (
    <Frame siteName={site.siteName}>
      <div className="mb-6">
        <h1 className="text-[20px] font-semibold tracking-tight">{album.name}</h1>
        <p className="mt-1 text-[12.5px] text-muted">共 {list.length} 张图片</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {list.map((img) => (
          <a
            key={img.id}
            href={`/s/${token}/raw?image=${img.id}`}
            target="_blank"
            rel="noreferrer"
            className="group relative aspect-square overflow-hidden rounded-xl bg-[#eae8e2]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/s/${token}/raw?image=${img.id}&p=thumb`}
              alt={img.filename}
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
          </a>
        ))}
      </div>
      {list.length === 0 && (
        <p className="py-16 text-center text-[12.5px] text-muted">这个相册还没有图片。</p>
      )}
    </Frame>
  );
}

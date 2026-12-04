import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { getSiteConfig } from '@/lib/settings';
import { getGuestConfig, guestUploadsToday, prepareGuest } from '@/lib/guest';
import { galleryStats, listPublicPhotos } from '@/lib/gallery';
import { clientIpFromHeaders, formatBytes } from '@/lib/utils';
import { SiteHeader, SiteFooter } from '@/components/site/SiteHeader';
import { HomeUploader } from '@/components/site/HomeUploader';
import { PhotoGrid } from '@/components/site/PhotoGrid';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  // 只有真实登录才跳控制台；演示模式的兜底身份仍停留在公开首页
  const user = await getSessionUser(false);
  if (user) redirect('/dashboard');
  // 顶栏按「是否可用控制台」显示按钮，演示环境下显示「控制台」而非「登录」
  const viewer = await getSessionUser();

  const site = await getSiteConfig();
  const guest = await getGuestConfig();

  const [stats, latest] = await Promise.all([
    galleryStats(),
    site.exploreEnabled && site.homeShowcase
      ? listPublicPhotos({ perPage: 12, sort: 'new' })
      : Promise.resolve({ items: [], total: 0, page: 1, perPage: 12, hasMore: false }),
  ]);

  // 游客上传额度：只有开启时才需要准备访客账号
  let quota = { dailyLimit: 0, remaining: 0, maxFileSize: 0, allowedExt: [] as string[] };
  if (guest.enabled) {
    const { group } = await prepareGuest();
    const ip = clientIpFromHeaders(await headers());
    const used = await guestUploadsToday(ip);
    quota = {
      dailyLimit: group.ratePerDay,
      remaining: group.ratePerDay > 0 ? Math.max(0, group.ratePerDay - used) : 0,
      maxFileSize: group.maxFileSize,
      allowedExt: group.allowedExt.split(',').map((s) => s.trim()).filter(Boolean),
    };
  }

  return (
    <div className="min-h-dvh bg-canvas">
      <SiteHeader siteName={site.siteName} signedIn={!!viewer} exploreEnabled={site.exploreEnabled} />

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-[1200px] px-5 pb-14 pt-12 lg:pt-16">
          <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[10.5px] text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                自托管 · 数据在自己的服务器
              </span>

              <h1 className="mt-5 text-[34px] font-semibold leading-[1.2] tracking-tight sm:text-[40px]">
                把图片<span className="text-accent">握在自己</span>手里
              </h1>

              <p className="mt-4 max-w-[440px] text-[13.5px] leading-[1.85] text-ink-soft">
                自建的图床与云端相册。图片存在本地磁盘或任意 S3 兼容对象存储，上传即得直链，
                支持相册、分享、防盗链与 URL 参数云处理。
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <Link href={guest.enabled ? '/upload' : '/login'} className="btn-primary h-10 px-5 text-[13px]">
                  {guest.enabled ? '开始上传' : '登录后使用'}
                </Link>
                {site.exploreEnabled && (
                  <Link href="/explore" className="btn-outline h-10 px-5 text-[13px]">
                    逛逛广场
                  </Link>
                )}
              </div>

              <dl className="mt-9 flex flex-wrap items-center gap-x-8 gap-y-3">
                {[
                  ['公开图片', stats.photos.toLocaleString()],
                  ['创作者', stats.authors.toLocaleString()],
                  ['已存储', formatBytes(stats.bytes)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dd className="text-[19px] font-semibold tabular-nums tracking-tight">{value}</dd>
                    <dt className="mt-0.5 text-[10.5px] text-muted">{label}</dt>
                  </div>
                ))}
              </dl>
            </div>

            <div className="lg:pl-2">
              <HomeUploader
                enabled={guest.enabled}
                captcha={guest.captcha}
                dailyLimit={quota.dailyLimit}
                remaining={quota.remaining}
                maxFileSize={quota.maxFileSize}
                allowedExt={quota.allowedExt}
              />
            </div>
          </div>
        </section>

        {/* 功能三点 */}
        <section className="border-y border-line/70 bg-[#fbfaf6]">
          <div className="mx-auto grid max-w-[1200px] gap-6 px-5 py-9 sm:grid-cols-3">
            {[
              {
                title: '多种存储',
                desc: '本地磁盘，或 OSS / COS / R2 / MinIO 等 S3 兼容存储，随时迁移。',
                icon: 'M4 7.5C4 6.1 7.6 5 12 5s8 1.1 8 2.5S16.4 10 12 10 4 8.9 4 7.5Zm0 0v9c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-9',
              },
              {
                title: '参数化处理',
                desc: '地址后加 ?w=800&f=webp，按需生成尺寸与格式，首次访问即缓存。',
                icon: 'M4 6h16M4 12h10M4 18h6',
              },
              {
                title: '分享与防护',
                desc: '图片与相册可设密码、有效期与次数，配合防盗链与签名直链使用。',
                icon: 'M12 3l7 4v5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V7l7-4Z',
              },
            ].map((item) => (
              <div key={item.title} className="flex gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-accent ring-1 ring-line">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6">
                    <path d={item.icon} strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div>
                  <div className="text-[12.5px] font-medium">{item.title}</div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 最新上传 */}
        {site.exploreEnabled && site.homeShowcase && latest.items.length > 0 && (
          <section className="mx-auto max-w-[1200px] px-5 py-12">
            <div className="mb-5 flex items-end justify-between">
              <div>
                <h2 className="text-[17px] font-semibold tracking-tight">最新上传</h2>
                <p className="mt-1 text-[11.5px] text-muted">来自广场的公开图片</p>
              </div>
              <Link
                href="/explore"
                className="group inline-flex items-center gap-1 text-[12px] text-ink-soft hover:text-ink"
              >
                进入广场
                <svg
                  viewBox="0 0 16 16"
                  className="h-3.5 w-3.5 transition group-hover:translate-x-0.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <path d="M6 3.5 10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </div>
            <PhotoGrid initial={latest.items} total={latest.items.length} />
          </section>
        )}
      </main>

      <SiteFooter siteName={site.siteName} />
    </div>
  );
}

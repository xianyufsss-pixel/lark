import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Toaster } from '@/components/Toaster';
import { PwaRegister } from '@/components/PwaRegister';
import { getSiteConfig } from '@/lib/settings';
import { appearanceCss } from '@/lib/appearance';
import { cookies } from 'next/headers';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const site = await getSiteConfig();
    return {
      title: `${site.siteName} · 图床`,
      description: site.siteDescription || '自建的图床与云端相册：多存储、相册管理、参数化图片处理与开放 API。',
      manifest: '/manifest.webmanifest',
      appleWebApp: { capable: true, title: site.siteName || '云雀 Lark', statusBarStyle: 'default' },
      icons: {
        ...(site.appearance.faviconUrl ? { icon: site.appearance.faviconUrl } : { icon: '/icon-192.png' }),
        apple: '/apple-touch-icon.png',
      },
    };
  } catch {
    return {
      title: '云雀 Lark · 图床',
      description: '自建的图床与云端相册：多存储、相册管理、参数化图片处理与开放 API。',
      manifest: '/manifest.webmanifest',
      icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' },
    };
  }
}

export const viewport: Viewport = {
  themeColor: '#f5f4f0',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [site, cookieStore] = await Promise.all([getSiteConfig().catch(() => null), cookies()]);
  const css = site ? appearanceCss(site.appearance) : '';
  const theme = cookieStore.get('lark_theme')?.value || 'system';
  const pack = ['default', 'classic', 'midnight', 'sakura', 'forest', 'ocean', 'mono', 'sunset'].includes(site?.themePack ?? '')
    ? (site?.themePack as string)
    : 'default';

  return (
    <html lang="zh-CN" data-theme={theme === 'dark' || theme === 'light' ? theme : undefined} data-pack={pack}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var m=document.cookie.match(/lark_theme=([^;]+)/);var t=m?m[1]:'system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',d?'dark':'light');})();`,
          }}
        />
        {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      </head>
      <body>
        {children}
        <Toaster />
        <PwaRegister />
      </body>
    </html>
  );
}

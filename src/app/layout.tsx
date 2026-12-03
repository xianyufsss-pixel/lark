import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Toaster } from '@/components/Toaster';

export const metadata: Metadata = {
  title: '云雀 Lark · 图床',
  description: '自建的图床与云端相册：多存储、相册管理、参数化图片处理与开放 API。',
};

export const viewport: Viewport = {
  themeColor: '#f5f4f0',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}

import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 原生模块不参与打包，交给 Node 直接 require
  serverExternalPackages: [
    'better-sqlite3',
    'sharp',
    'nodemailer',
    'ssh2',
    'ssh2-sftp-client',
    'basic-ftp',
    'webdav',
  ],
  images: { unoptimized: true },
  experimental: {
    serverActions: { bodySizeLimit: '50mb' },
  },
};

export default nextConfig;

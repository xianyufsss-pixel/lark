'use client';

import { useEffect, useState } from 'react';

/** 用 qrcode 生成 data URL 展示，支持下载 PNG */
export function QrCode({
  text,
  size = 200,
  className = '',
}: {
  text: string;
  size?: number;
  className?: string;
}) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let cancelled = false;
    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(text, {
          width: size,
          margin: 2,
          color: { dark: '#17171c', light: '#ffffff' },
          errorCorrectionLevel: 'M',
        }),
      )
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc('');
      });
    return () => {
      cancelled = true;
    };
  }, [text, size]);

  if (!src) {
    return (
      <div
        className={`flex items-center justify-center bg-[#f0eee9] ${className}`}
        style={{ width: size, height: size }}
      >
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-accent" />
      </div>
    );
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="二维码" width={size} height={size} className={className} />;
}

export function downloadQrCode(text: string, filename: string) {
  return import('qrcode')
    .then((QRCode) =>
      QRCode.toDataURL(text, {
        width: 640,
        margin: 3,
        color: { dark: '#17171c', light: '#ffffff' },
      }),
    )
    .then((url) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
    });
}

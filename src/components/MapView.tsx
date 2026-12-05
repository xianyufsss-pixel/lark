'use client';

import { useEffect, useState } from 'react';

type Point = {
  id: number;
  filename: string;
  lat: number;
  lng: number;
  url: string;
  taken_at: number | null;
  camera: string | null;
};

/** 等距圆柱投影：经度 -180~180 → x 0~1000，纬度 90~-90 → y 0~500 */
function project(lat: number, lng: number) {
  return { x: ((lng + 180) / 360) * 1000, y: ((90 - lat) / 180) * 500 };
}

export function MapView() {
  const [points, setPoints] = useState<Point[]>([]);
  const [active, setActive] = useState<Point | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v2/images/map', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json.status === 'success') setPoints(json.data.data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="mx-auto max-w-[1100px] px-5 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">图片地图</h1>
          <p className="mt-1 text-[13px] text-muted">在地图上查看带有 GPS 信息的照片（{points.length} 张）。</p>
        </div>
      </div>

      {loading ? (
        <p className="py-20 text-center text-[13px] text-muted">加载中…</p>
      ) : points.length === 0 ? (
        <div className="card mt-8 py-20 text-center">
          <p className="text-[14px] font-medium">还没有带定位的照片</p>
          <p className="mt-2 text-[12.5px] text-muted">上传包含 GPS 信息的原图（关闭「清除 EXIF」）后，就会出现在这里。</p>
        </div>
      ) : (
        <div className="card mt-6 overflow-hidden p-3">
          <svg viewBox="0 0 1000 500" className="w-full rounded-xl bg-[#e8f0f4]" role="img" aria-label="世界地图">
            {/* 简化大陆轮廓 */}
            <g fill="#c6d8c0" stroke="#aec3a6" strokeWidth="1">
              {/* 北美 */}
              <path d="M120 70 L250 60 L300 100 L280 150 L230 160 L200 210 L160 190 L130 140 Z" />
              {/* 南美 */}
              <path d="M250 250 L300 240 L320 300 L300 380 L270 420 L250 360 L240 300 Z" />
              {/* 欧亚 */}
              <path d="M500 70 L780 60 L850 110 L820 180 L700 190 L640 230 L560 200 L520 150 Z" />
              {/* 非洲 */}
              <path d="M480 230 L580 220 L600 300 L560 380 L500 400 L470 330 Z" />
              {/* 澳洲 */}
              <path d="M800 340 L880 330 L900 390 L830 410 L790 380 Z" />
            </g>
            {/* 经纬网格 */}
            <g stroke="#ffffff" strokeOpacity="0.5" strokeWidth="0.5">
              {[125, 250, 375, 500, 625, 750, 875].map((x) => <line key={`x${x}`} x1={x} y1="0" x2={x} y2="500" />)}
              {[100, 200, 300, 400].map((y) => <line key={`y${y}`} x1="0" y1={y} x2="1000" y2={y} />)}
            </g>
            {/* 图片定位点 */}
            {points.map((p) => {
              const { x, y } = project(p.lat, p.lng);
              return (
                <g key={p.id} onClick={() => setActive(p)} className="cursor-pointer">
                  <circle cx={x} cy={y} r={active?.id === p.id ? 12 : 8} fill="#4b46e0" fillOpacity="0.25" />
                  <circle cx={x} cy={y} r={active?.id === p.id ? 5 : 3.5} fill="#4b46e0" stroke="#fff" strokeWidth="1.5" />
                </g>
              );
            })}
          </svg>

          {active && (
            <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-[#fbfaf7] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={active.url} alt={active.filename} className="h-14 w-14 shrink-0 rounded-lg object-cover" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium">{active.filename}</div>
                <div className="mt-0.5 text-[11px] text-muted">
                  {active.camera || '未知相机'} · {active.lat.toFixed(4)}, {active.lng.toFixed(4)}
                  {active.taken_at ? ` · ${new Date(active.taken_at).toLocaleDateString('zh-CN')}` : ''}
                </div>
              </div>
              <button onClick={() => setActive(null)} className="shrink-0 rounded-lg p-1 text-muted hover:bg-black/5">✕</button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Props = {
  file: File;
  onCancel: () => void;
  onApply: (file: File) => void;
};

type Box = { x: number; y: number; w: number; h: number };
type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

const MIN = 0.05;
const MAX_BOX_W = 560;
const MAX_BOX_H = 380;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 上传前的轻量编辑器：旋转 + 自由裁剪，全部在浏览器本地完成，不上传原图 */
export function ImageEditor({ file, onCancel, onApply }: Props) {
  const workRef = useRef<HTMLCanvasElement | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ mode: DragMode; sx: number; sy: number; box: Box } | null>(null);

  const [dim, setDim] = useState({ w: 0, h: 0 });
  const [crop, setCrop] = useState<Box>({ x: 0, y: 0, w: 1, h: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const animated = /gif|webp|avif/i.test(file.type);

  const scale = dim.w > 0 ? Math.min(MAX_BOX_W / dim.w, MAX_BOX_H / dim.h, 1) : 1;
  const dispW = Math.max(1, Math.round(dim.w * scale));
  const dispH = Math.max(1, Math.round(dim.h * scale));

  /* 载入原图到工作画布 */
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d')?.drawImage(img, 0, 0);
      workRef.current = canvas;
      setDim({ w: canvas.width, h: canvas.height });
      setCrop({ x: 0, y: 0, w: 1, h: 1 });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setError('图片解码失败，可能是格式不受支持');
      URL.revokeObjectURL(url);
    };
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const paint = useCallback(() => {
    const work = workRef.current;
    const preview = previewRef.current;
    if (!work || !preview) return;
    preview.width = dispW;
    preview.height = dispH;
    const ctx = preview.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dispW, dispH);
    ctx.drawImage(work, 0, 0, dispW, dispH);
  }, [dispW, dispH]);

  useEffect(() => {
    paint();
  }, [paint, dim]);

  const rotate = (dir: -1 | 1) => {
    const work = workRef.current;
    if (!work) return;
    const next = document.createElement('canvas');
    next.width = work.height;
    next.height = work.width;
    const ctx = next.getContext('2d');
    if (!ctx) return;
    ctx.translate(next.width / 2, next.height / 2);
    ctx.rotate((dir * Math.PI) / 2);
    ctx.drawImage(work, -work.width / 2, -work.height / 2);
    workRef.current = next;
    setDim({ w: next.width, h: next.height });
    setCrop({ x: 0, y: 0, w: 1, h: 1 });
  };

  const preset = (ratio: number | null) => {
    if (!ratio || dim.w === 0) return setCrop({ x: 0, y: 0, w: 1, h: 1 });
    const imgRatio = dim.w / dim.h;
    if (imgRatio > ratio) {
      const w = ratio / imgRatio;
      setCrop({ x: (1 - w) / 2, y: 0, w, h: 1 });
    } else {
      const h = imgRatio / ratio;
      setCrop({ x: 0, y: (1 - h) / 2, w: 1, h });
    }
  };

  /* 拖拽：移动裁剪框 / 拉四角 */
  const startDrag = (mode: DragMode) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { mode, sx: e.clientX, sy: e.clientY, box: { ...crop } };
    const move = (ev: PointerEvent) => {
      const st = dragRef.current;
      if (!st || dispW === 0 || dispH === 0) return;
      const dx = (ev.clientX - st.sx) / dispW;
      const dy = (ev.clientY - st.sy) / dispH;
      const b = st.box;
      let next: Box = { ...b };

      if (st.mode === 'move') {
        next.x = clamp(b.x + dx, 0, 1 - b.w);
        next.y = clamp(b.y + dy, 0, 1 - b.h);
      } else {
        const right = b.x + b.w;
        const bottom = b.y + b.h;
        if (st.mode === 'nw' || st.mode === 'sw') {
          next.x = clamp(b.x + dx, 0, right - MIN);
          next.w = right - next.x;
        } else {
          next.w = clamp(b.w + dx, MIN, 1 - b.x);
        }
        if (st.mode === 'nw' || st.mode === 'ne') {
          next.y = clamp(b.y + dy, 0, bottom - MIN);
          next.h = bottom - next.y;
        } else {
          next.h = clamp(b.h + dy, MIN, 1 - b.y);
        }
      }
      setCrop(next);
    };
    const up = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const apply = () => {
    const work = workRef.current;
    if (!work) return;
    const sx = Math.round(crop.x * dim.w);
    const sy = Math.round(crop.y * dim.h);
    const sw = Math.max(1, Math.round(crop.w * dim.w));
    const sh = Math.max(1, Math.round(crop.h * dim.h));

    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(work, sx, sy, sw, sh, 0, 0, sw, sh);

    setBusy(true);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    out.toBlob(
      (blob) => {
        setBusy(false);
        if (!blob) return setError('导出失败，请改用其他图片');
        const ext = type === 'image/png' ? 'png' : 'jpg';
        const name = `${file.name.replace(/\.[^.]+$/, '') || 'image'}.${ext}`;
        onApply(new File([blob], name, { type }));
      },
      type,
      0.92,
    );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const isFull = crop.w > 0.999 && crop.h > 0.999;
  const outSize = dim.w > 0 ? `${Math.round(crop.w * dim.w)} × ${Math.round(crop.h * dim.h)}` : '—';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      style={{ background: '#0c0e15' }}
      onClick={onCancel}
    >
      <div
        className="animate-fade w-full max-w-[640px] overflow-hidden rounded-2xl border border-line shadow-2xl"
        style={{ backgroundColor: '#ffffff' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium">裁剪与旋转</div>
            <div className="mt-0.5 truncate text-[11px] text-muted">
              {file.name} · {dim.w}×{dim.h} → {outSize}
            </div>
          </div>
          <button onClick={onCancel} className="rounded-lg p-1.5 text-muted hover:bg-black/5 hover:text-ink" aria-label="关闭">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex items-center justify-center bg-[#0f1117] p-4" style={{ minHeight: 240 }}>
          <div className="relative select-none" style={{ width: dispW, height: dispH }}>
            <canvas ref={previewRef} className="block h-full w-full" style={{ width: dispW, height: dispH }} />
            {dim.w > 0 && (
              <>
                <div
                  className="absolute cursor-move"
                  style={{
                    left: crop.x * dispW,
                    top: crop.y * dispH,
                    width: Math.max(1, crop.w * dispW),
                    height: Math.max(1, crop.h * dispH),
                    boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)',
                    outline: '1px solid rgba(255,255,255,0.9)',
                  }}
                  onPointerDown={startDrag('move')}
                >
                  <div className="pointer-events-none absolute left-1/3 top-0 h-full w-px bg-white/25" />
                  <div className="pointer-events-none absolute left-2/3 top-0 h-full w-px bg-white/25" />
                  <div className="pointer-events-none absolute left-0 top-1/3 h-px w-full bg-white/25" />
                  <div className="pointer-events-none absolute left-0 top-2/3 h-px w-full bg-white/25" />
                </div>
                {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                  <div
                    key={corner}
                    onPointerDown={startDrag(corner)}
                    className="absolute h-3 w-3 cursor-nwse-resize rounded-sm border border-white bg-white/90"
                    style={{
                      left: `calc(${(corner.includes('w') ? crop.x : crop.x + crop.w) * 100}% - 6px)`,
                      top: `calc(${(corner.includes('n') ? crop.y : crop.y + crop.h) * 100}% - 6px)`,
                      cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize',
                    }}
                  />
                ))}
              </>
            )}
          </div>
        </div>

        <div className="space-y-3 px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => rotate(-1)} className="btn-outline h-8 px-2.5 text-[11.5px]">
              向左转
            </button>
            <button onClick={() => rotate(1)} className="btn-outline h-8 px-2.5 text-[11.5px]">
              向右转
            </button>
            <button onClick={() => preset(1)} className="btn-outline h-8 px-2.5 text-[11.5px]">
              方形
            </button>
            <button onClick={() => preset(4 / 3)} className="btn-outline h-8 px-2.5 text-[11.5px]">
              4:3
            </button>
            <button onClick={() => preset(16 / 9)} className="btn-outline h-8 px-2.5 text-[11.5px]">
              16:9
            </button>
            <button onClick={() => preset(null)} className="btn-ghost h-8 px-2.5 text-[11.5px]">
              全图
            </button>
          </div>

          {animated && (
            <p className="rounded-lg bg-[#fdf6e9] px-3 py-2 text-[11px] leading-relaxed text-[#8a6a2f]">
              这是一张动图，编辑后会被导出成静态图片，动效会丢失。
            </p>
          )}
          {error && <p className="text-[11.5px] text-danger">{error}</p>}

          <div className="flex items-center justify-between gap-3 border-t border-line-soft pt-3">
            <span className="text-[11px] text-muted">
              {isFull ? '未裁剪，仅按当前方向导出' : `裁剪区域 ${outSize} 像素`}
            </span>
            <div className="flex gap-2">
              <button onClick={onCancel} className="btn-outline h-9 px-3.5 text-[12px]">
                取消
              </button>
              <button onClick={apply} disabled={busy || dim.w === 0} className="btn-primary h-9 px-3.5 text-[12px]">
                {busy ? '处理中…' : '应用到上传'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

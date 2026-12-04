'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatBytes } from '@/lib/utils';
import { useGuestUpload } from '@/lib/useGuestUpload';

type Props = {
  enabled: boolean;
  captcha: boolean;
  dailyLimit: number;
  remaining: number;
  maxFileSize: number;
  allowedExt: string[];
};

function copy(text: string) {
  navigator.clipboard?.writeText(text).then(
    () => toast('直链已复制'),
    () => toast('复制失败，请手动选择', 'error'),
  );
}

export function HomeUploader({ enabled, captcha, dailyLimit, remaining, maxFileSize, allowedExt }: Props) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const { results, left, question, answer, setAnswer, enqueue, busy, clearResults } = useGuestUpload({
    captcha,
    maxFileSize,
    allowedExt,
    initialRemaining: remaining,
    dailyLimit,
  });

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!enabled) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (files.length > 0) {
        e.preventDefault();
        void enqueue(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [enabled, enqueue]);

  if (!enabled) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-[0_1px_2px_rgba(23,23,28,0.04),0_18px_40px_-28px_rgba(23,23,28,0.35)]">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#f3f2ed] text-ink-soft">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M12 16V4m0 0L8 8m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <p className="mt-3 text-[13.5px] font-medium">登录后上传</p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
          本站未开放游客上传，注册账号即可获得独立空间与相册。
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Link href="/login" className="btn-primary h-9 px-4 text-[12.5px]">
            登录 / 注册
          </Link>
          <Link href="/explore" className="btn-outline h-9 px-4 text-[12.5px]">
            逛逛广场
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-3 shadow-[0_1px_2px_rgba(23,23,28,0.04),0_24px_50px_-32px_rgba(23,23,28,0.4)]">
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          dragDepth.current -= 1;
          if (dragDepth.current <= 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          void enqueue(Array.from(e.dataTransfer.files));
        }}
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-8 text-center transition ${
          dragging ? 'border-accent/60 bg-accent-soft/60' : 'border-line hover:border-accent/40 hover:bg-[#fbfbff]'
        }`}
      >
        <div
          className={`flex h-11 w-11 items-center justify-center rounded-xl transition ${
            dragging ? 'bg-accent text-white' : 'bg-[#f3f2ed] text-ink-soft'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M12 16V4m0 0L8 8m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <p className="mt-3 text-[13.5px] font-medium">{dragging ? '松开即可上传' : '拖拽图片到这里'}</p>
        <p className="mt-1 text-[11px] text-muted">
          或点击选择 · 支持粘贴
          {maxFileSize > 0 && ` · 单张 ≤ ${Math.round(maxFileSize / 1024 / 1024)} MB`}
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            inputRef.current?.click();
          }}
          className="btn-primary mt-3.5 h-9 px-4 text-[12.5px]"
        >
          {busy ? '上传中…' : '选择图片'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={allowedExt.map((e) => `image/${e === 'jpg' ? 'jpeg' : e}`).join(',')}
          multiple
          className="hidden"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            void enqueue(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
      </div>

      {captcha && (
        <div className="mt-2 flex items-center gap-2 rounded-xl border border-line bg-[#fbfaf7] px-3 py-2">
          <span className="shrink-0 text-[11.5px] text-muted">验证</span>
          <span className="select-none font-mono text-[12.5px]">{question || '…'}</span>
          <input
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            inputMode="numeric"
            placeholder="答案"
            className="h-7 w-16 rounded-md border border-line bg-surface px-2 text-[12px] outline-none focus:border-accent/50"
          />
          {dailyLimit > 0 && (
            <span className="ml-auto shrink-0 text-[10.5px] text-muted">今日还剩 {left} 张</span>
          )}
        </div>
      )}

      {results.length > 0 && (
        <div className="mt-2.5 space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10.5px] font-medium uppercase tracking-wide text-muted">上传完成</span>
            <button type="button" onClick={clearResults} className="text-[10.5px] text-muted hover:text-ink">
              清空
            </button>
          </div>
          {results.slice(0, 3).map((item) => (
            <div key={item.id} className="flex items-center gap-2 rounded-lg border border-line bg-[#fbfaf7] p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.thumb} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-mono text-[10px] text-ink-soft">{item.url}</div>
                <div className="text-[9.5px] text-muted">
                  {item.width}×{item.height} · {formatBytes(item.size)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => copy(item.url)}
                className="shrink-0 rounded-md bg-ink px-2 py-1 text-[10px] font-medium text-white hover:bg-ink/85"
              >
                复制
              </button>
            </div>
          ))}
          {results.length > 3 && (
            <Link href="/upload" className="block px-1 text-[10.5px] text-muted hover:text-ink">
              还有 {results.length - 3} 张，前往上传页查看 →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatBytes } from '@/lib/utils';

type Recent = { id: number; url: string; name: string };

type ResultItem = {
  id: number;
  filename: string;
  url: string;
  thumb: string;
  size: number;
  width: number;
  height: number;
  markdown: string;
  html: string;
};

type QueueItem = {
  id: string;
  file: File;
  preview: string;
  status: 'waiting' | 'uploading' | 'done' | 'error';
  message?: string;
};

type Props = {
  captcha: boolean;
  dailyLimit: number;
  remaining: number;
  maxFileSize: number;
  allowedExt: string[];
  retentionDays: number;
  recent: Recent[];
};

const uid = () => Math.random().toString(36).slice(2, 9);

/** 本地/内网访问时后端给的是相对路径，复制前补成绝对地址 */
function absolute(url: string) {
  if (!url.startsWith('/') || typeof window === 'undefined') return url;
  return `${window.location.origin}${url}`;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 非 HTTPS 环境下 clipboard API 不可用，退回复制命令
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  }
}

export function GuestUploader({
  captcha,
  dailyLimit,
  remaining,
  maxFileSize,
  allowedExt,
  retentionDays,
  recent,
}: Props) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [left, setLeft] = useState(remaining);
  const [dragging, setDragging] = useState(false);
  const [question, setQuestion] = useState('');
  const [ticket, setTicket] = useState('');
  const [answer, setAnswer] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const dragDepth = useRef(0);
  const usedRef = useRef(0);

  const refreshChallenge = useCallback(async () => {
    try {
      const res = await fetch('/api/v2/guest/challenge', { cache: 'no-store' });
      const json = await res.json();
      if (json.status !== 'success') return;
      setQuestion(json.data.question);
      setTicket(json.data.ticket);
      setAnswer('');
      usedRef.current = 0;
    } catch {
      /* 忽略：提交时会明确报错 */
    }
  }, []);

  useEffect(() => {
    if (captcha) void refreshChallenge();
  }, [captcha, refreshChallenge]);

  const patch = (id: string, partial: Partial<QueueItem>) =>
    setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...partial } : it)));

  const uploadOne = useCallback(
    async (item: QueueItem) => {
      if (captcha && (!ticket || !answer.trim())) {
        patch(item.id, { status: 'error', message: '请先完成验证码' });
        return false;
      }

      patch(item.id, { status: 'uploading' });
      const fd = new FormData();
      fd.append('file', item.file);
      if (captcha) {
        fd.append('captcha_ticket', ticket);
        fd.append('captcha_answer', answer.trim());
      }

      try {
        const res = await fetch('/api/v2/guest/upload', { method: 'POST', body: fd });
        const json = await res.json();
        if (json.status !== 'success') throw new Error(json.message || '上传失败');

        const data = json.data;
        setResults((prev) => [
          {
            id: data.id,
            filename: data.filename,
            url: absolute(data.public_url),
            thumb: absolute(data.thumb_url),
            size: data.size,
            width: data.width,
            height: data.height,
            markdown: data.links.markdown.replace(data.public_url, absolute(data.public_url)),
            html: data.links.html.replace(data.public_url, absolute(data.public_url)),
          },
          ...prev,
        ]);
        if (typeof data.remaining === 'number' && data.daily_limit > 0) setLeft(data.remaining);
        patch(item.id, { status: 'done' });

        if (captcha) {
          usedRef.current += 1;
          if (usedRef.current >= 5) void refreshChallenge();
        }
        return true;
      } catch (err) {
        patch(item.id, { status: 'error', message: err instanceof Error ? err.message : '上传失败' });
        return false;
      }
    },
    [answer, captcha, refreshChallenge, ticket],
  );

  const enqueue = useCallback(
    async (files: File[]) => {
      if (busyRef.current) {
        toast('上一批还在上传，请稍候', 'info');
        return;
      }

      const accepted: QueueItem[] = [];
      for (const file of files) {
        const ext = (file.name.split('.').pop() || '').toLowerCase().replace('jpeg', 'jpg');
        if (allowedExt.length > 0 && !allowedExt.includes(ext)) {
          toast(`${file.name}：不支持的格式`, 'error');
          continue;
        }
        if (maxFileSize > 0 && file.size > maxFileSize) {
          toast(`${file.name}：超过 ${Math.round(maxFileSize / 1024 / 1024)} MB`, 'error');
          continue;
        }
        accepted.push({
          id: uid(),
          file,
          preview: URL.createObjectURL(file),
          status: 'waiting',
        });
      }
      if (accepted.length === 0) return;

      setQueue((prev) => [...accepted, ...prev]);
      busyRef.current = true;
      let ok = 0;
      for (const item of accepted) {
        if (await uploadOne(item)) ok += 1;
      }
      busyRef.current = false;
      if (ok > 0) toast(`已上传 ${ok} 张`);
    },
    [allowedExt, maxFileSize, uploadOne],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (files.length > 0) {
        e.preventDefault();
        void enqueue(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [enqueue]);

  const dailyHint =
    dailyLimit > 0 ? `今日还可上传 ${left} / ${dailyLimit} 张` : '不限上传次数';
  const sizeHint = maxFileSize > 0 ? `单张 ≤ ${Math.round(maxFileSize / 1024 / 1024)} MB` : '单张大小不限';
  const keepHint = retentionDays > 0 ? `保留 ${retentionDays} 天后自动清理` : '长期保存';

  return (
    <div>
      <div className="mx-auto max-w-[640px] text-center">
        <h1 className="text-[26px] font-semibold tracking-tight">临时图床</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          拖拽、粘贴或选择图片，上传后立即得到直链、Markdown 与 HTML 代码。无需注册。
        </p>
      </div>

      <div className="mt-7 grid gap-4 lg:grid-cols-[1fr_280px]">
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
          className={`group flex min-h-[280px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragging
              ? 'border-accent/60 bg-accent-soft/60'
              : 'border-line bg-surface hover:border-accent/40 hover:bg-[#fbfbff]'
          }`}
        >
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-xl transition ${
              dragging ? 'bg-accent text-white' : 'bg-[#f3f2ed] text-ink-soft group-hover:bg-accent-soft group-hover:text-accent'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M12 16V4m0 0L8 8m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <p className="mt-4 text-[14.5px] font-medium">
            {dragging ? '松开即可上传' : '拖拽图片到这里'}
          </p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              inputRef.current?.click();
            }}
            className="btn-primary mt-3 h-9 px-4 text-[12.5px]"
          >
            选择图片
          </button>
          <p className="mt-1.5 text-[11.5px] text-muted">
            也可以直接 <kbd className="rounded border border-line bg-[#f7f6f2] px-1.5 py-0.5 text-[10.5px]">Ctrl</kbd>
            {' + '}
            <kbd className="rounded border border-line bg-[#f7f6f2] px-1.5 py-0.5 text-[10.5px]">V</kbd> 粘贴
          </p>
          <p className="mt-4 text-[11px] leading-relaxed text-muted">
            {sizeHint} · {keepHint}
            <br />
            {allowedExt.map((e) => e.toUpperCase()).join(' / ')}
          </p>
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

        <aside className="space-y-3">
          <div className="rounded-2xl border border-line bg-surface p-4">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted">今日额度</div>
            <div className="mt-1.5 text-[19px] font-semibold tabular-nums">
              {dailyLimit > 0 ? left : '∞'}
              {dailyLimit > 0 && <span className="ml-1 text-[12px] font-normal text-muted">/ {dailyLimit} 张</span>}
            </div>
            <p className="mt-1 text-[11px] text-muted">{dailyLimit > 0 ? '按 IP 计算，每日 0 点重置' : '不限制每日次数'}</p>
          </div>

          {captcha && (
            <div className="rounded-2xl border border-line bg-surface p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted">验证码</div>
              <div className="mt-2 flex items-center gap-2">
                <span className="select-none rounded-lg bg-[#f6f5f1] px-2.5 py-1.5 font-mono text-[13px] tracking-wide">
                  {question || '加载中…'}
                </span>
                <button
                  type="button"
                  onClick={() => void refreshChallenge()}
                  className="text-[11px] text-muted underline-offset-2 hover:text-ink hover:underline"
                >
                  换一题
                </button>
              </div>
              <input
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                inputMode="numeric"
                placeholder="输入答案"
                className="input mt-2 text-[13px]"
              />
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
                一次验证可上传 5 张，之后自动换题。
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-line bg-[#fbfaf7] p-4 text-[11px] leading-relaxed text-muted">
            上传的图片会进入公共图库，任何人知道链接都能访问。请勿上传隐私或敏感内容。
          </div>
        </aside>
      </div>

      {queue.length > 0 && (
        <section className="mt-8">
          <h2 className="text-[12px] font-medium uppercase tracking-wide text-muted">上传队列</h2>
          <div className="mt-2.5 space-y-1.5">
            {queue.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.preview} alt="" className="h-9 w-9 rounded-md object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px]">{item.file.name}</div>
                  <div className="text-[10.5px] text-muted">
                    {formatBytes(item.file.size)}
                    {item.message ? ` · ${item.message}` : ''}
                  </div>
                </div>
                <span
                  className={`shrink-0 text-[11px] ${
                    item.status === 'error'
                      ? 'text-danger'
                      : item.status === 'done'
                        ? 'text-emerald-600'
                        : 'text-muted'
                  }`}
                >
                  {item.status === 'waiting' && '等待中'}
                  {item.status === 'uploading' && '上传中…'}
                  {item.status === 'done' && '完成'}
                  {item.status === 'error' && '失败'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {results.length > 0 && (
        <section className="mt-8">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[12px] font-medium uppercase tracking-wide text-muted">本次上传</h2>
            <button
              type="button"
              onClick={() => setResults([])}
              className="text-[11px] text-muted hover:text-ink"
            >
              清空
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((item) => (
              <ResultCard key={item.id} item={item} />
            ))}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="mt-10">
          <h2 className="text-[12px] font-medium uppercase tracking-wide text-muted">最近上传</h2>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {recent.map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="group relative aspect-square overflow-hidden rounded-xl border border-line bg-[#f6f5f1]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${item.url}?p=thumb`}
                  alt={item.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                />
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ResultCard({ item }: { item: ResultItem }) {
  const [tab, setTab] = useState<'url' | 'md' | 'html'>('url');

  const value = tab === 'url' ? item.url : tab === 'md' ? item.markdown : item.html;
  const label = tab === 'url' ? '直链' : tab === 'md' ? 'Markdown' : 'HTML';

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <a
        href={item.url}
        target="_blank"
        rel="noreferrer"
        className="flex h-[168px] items-center justify-center bg-[#f6f5f1]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.thumb} alt={item.filename} className="max-h-full max-w-full object-contain" />
      </a>
      <div className="p-3">
        <div className="truncate text-[11.5px] font-medium" title={item.filename}>
          {item.filename}
        </div>
        <div className="mt-0.5 text-[10.5px] text-muted tabular-nums">
          {item.width}×{item.height} · {formatBytes(item.size)}
        </div>

        <div className="mt-2 flex gap-1">
          {(
            [
              ['url', '直链'],
              ['md', 'Markdown'],
              ['html', 'HTML'],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-1.5 py-0.5 text-[10.5px] transition ${
                tab === key ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-black/[0.03]'
              }`}
            >
              {text}
            </button>
          ))}
        </div>

        <div className="mt-1.5 flex items-center gap-1.5">
          <input
            readOnly
            value={value}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-md border border-line bg-[#fbfaf7] px-2 py-1.5 font-mono text-[10.5px] text-ink-soft outline-none"
          />
          <button
            type="button"
            onClick={async () => {
              if (await copyText(value)) toast(`已复制${label}`);
              else toast('复制失败，请手动选择', 'error');
            }}
            className="shrink-0 rounded-md bg-ink px-2 py-1.5 text-[10.5px] font-medium text-white transition hover:bg-ink/85"
          >
            复制
          </button>
        </div>
      </div>
    </div>
  );
}

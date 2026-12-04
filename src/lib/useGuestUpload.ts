'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '@/lib/toast';

export type UploadResult = {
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

export type QueueItem = {
  id: string;
  file: File;
  preview: string;
  status: 'waiting' | 'uploading' | 'done' | 'error';
  message?: string;
};

const uid = () => Math.random().toString(36).slice(2, 9);

/** 本地/内网访问时后端给的是相对路径，复制前补成绝对地址 */
export function absolute(url: string) {
  if (!url.startsWith('/') || typeof window === 'undefined') return url;
  return `${window.location.origin}${url}`;
}

type Options = {
  captcha: boolean;
  maxFileSize: number;
  allowedExt: string[];
  initialRemaining: number;
  dailyLimit: number;
};

/**
 * 游客上传的队列与验证码状态。
 * 首页的紧凑上传卡与 /upload 完整页共用同一套逻辑。
 */
export function useGuestUpload({ captcha, maxFileSize, allowedExt, initialRemaining, dailyLimit }: Options) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [results, setResults] = useState<UploadResult[]>([]);
  const [left, setLeft] = useState(initialRemaining);
  const [question, setQuestion] = useState('');
  const [ticket, setTicket] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);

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
      /* 提交时会明确报错 */
    }
  }, []);

  useEffect(() => {
    if (captcha) void refreshChallenge();
  }, [captcha, refreshChallenge]);

  const patch = useCallback((id: string, partial: Partial<QueueItem>) => {
    setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...partial } : it)));
  }, []);

  const uploadOne = useCallback(
    async (item: QueueItem): Promise<boolean> => {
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
        const url = absolute(data.public_url);
        setResults((prev) => [
          {
            id: data.id,
            filename: data.filename,
            url,
            thumb: absolute(data.thumb_url),
            size: data.size,
            width: data.width,
            height: data.height,
            markdown: data.links.markdown.replace(data.public_url, url),
            html: data.links.html.replace(data.public_url, url),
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
    [answer, captcha, patch, refreshChallenge, ticket],
  );

  const enqueue = useCallback(
    async (files: File[]): Promise<number> => {
      if (busy) {
        toast('上一批还在上传，请稍候', 'info');
        return 0;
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
        accepted.push({ id: uid(), file, preview: URL.createObjectURL(file), status: 'waiting' });
      }
      if (accepted.length === 0) return 0;

      setQueue((prev) => [...accepted, ...prev]);
      setBusy(true);
      let ok = 0;
      for (const item of accepted) {
        if (await uploadOne(item)) ok += 1;
      }
      setBusy(false);
      if (ok > 0) toast(`已上传 ${ok} 张`);
      return ok;
    },
    [allowedExt, busy, maxFileSize, uploadOne],
  );

  return {
    queue,
    results,
    left,
    question,
    answer,
    setAnswer,
    busy,
    dailyLimit,
    refreshChallenge,
    enqueue,
    clearResults: () => setResults([]),
  };
}

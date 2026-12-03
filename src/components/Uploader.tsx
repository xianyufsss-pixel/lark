'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useWorkspace } from './Workspace';
import { toast } from '@/lib/toast';
import { formatBytes } from '@/lib/utils';

type Status = 'queued' | 'uploading' | 'done' | 'error';

type QueueItem = {
  id: string;
  file: File;
  preview: string;
  progress: number;
  status: Status;
  message?: string;
};

type UploaderValue = {
  open: () => void;
  enqueue: (files: File[]) => void;
};

const Ctx = createContext<UploaderValue | null>(null);

export function useUploader() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useUploader must be used inside UploaderProvider');
  return ctx;
}

const uid = () => Math.random().toString(36).slice(2, 10);

export function UploaderProvider({ children }: { children: React.ReactNode }) {
  const { refreshProfile, refreshAlbums } = useWorkspace();
  const [items, setItems] = useState<QueueItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const itemsRef = useRef<QueueItem[]>([]);
  const runningRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const hideTimer = useRef<number | null>(null);

  const commit = useCallback((next: QueueItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const patch = useCallback(
    (id: string, partial: Partial<QueueItem>) => {
      commit(itemsRef.current.map((it) => (it.id === id ? { ...it, ...partial } : it)));
    },
    [commit],
  );

  const uploadOne = useCallback(
    (item: QueueItem) =>
      new Promise<void>((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/v2/upload');
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            patch(item.id, { progress: Math.max(2, Math.round((e.loaded / e.total) * 100)) });
          }
        };
        xhr.onload = () => {
          let json: any = null;
          try {
            json = JSON.parse(xhr.responseText);
          } catch {
            /* ignore */
          }
          if (xhr.status >= 200 && xhr.status < 300 && json?.status === 'success') {
            const dedupe = json?.data?.dedupe === true;
            patch(item.id, {
              status: 'done',
              progress: 100,
              message: dedupe ? '已存在，秒传完成' : '上传完成',
            });
          } else {
            const msg = json?.message || `上传失败（${xhr.status}）`;
            patch(item.id, { status: 'error', message: msg });
          }
          resolve();
        };
        xhr.onerror = () => {
          patch(item.id, { status: 'error', message: '网络错误，请重试' });
          resolve();
        };
        const fd = new FormData();
        fd.append('file', item.file);
        xhr.send(fd);
      }),
    [patch],
  );

  const pump = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    try {
      for (;;) {
        const next = itemsRef.current.find((i) => i.status === 'queued');
        if (!next) break;
        patch(next.id, { status: 'uploading', progress: 1 });
        await uploadOne(next);
      }
    } finally {
      runningRef.current = false;
    }

    const list = itemsRef.current;
    const failed = list.filter((i) => i.status === 'error').length;
    const ok = list.filter((i) => i.status === 'done').length;

    if (ok > 0) {
      toast(failed > 0 ? `已上传 ${ok} 张，${failed} 张失败` : `已上传 ${ok} 张图片`, failed ? 'info' : 'success');
      void refreshProfile();
      void refreshAlbums();
      window.dispatchEvent(new CustomEvent('lark:uploaded'));
    }

    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (itemsRef.current.every((i) => i.status === 'done' || i.status === 'error')) {
        commit([]);
      }
    }, 6000);
  }, [commit, patch, refreshAlbums, refreshProfile, uploadOne]);

  const enqueue = useCallback(
    (files: File[]) => {
      const picked = files.filter((f) => f.type.startsWith('image/'));
      if (picked.length === 0) {
        toast('只支持图片文件', 'error');
        return;
      }
      const additions: QueueItem[] = picked.map((file) => ({
        id: uid(),
        file,
        preview: URL.createObjectURL(file),
        progress: 0,
        status: 'queued',
      }));
      commit([...itemsRef.current, ...additions]);
      setCollapsed(false);
      void pump();
    },
    [commit, pump],
  );

  const open = useCallback(() => inputRef.current?.click(), []);

  // 拖拽到窗口任意位置
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) enqueue(files);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [enqueue]);

  // 粘贴上传
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        enqueue(files);
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [enqueue]);

  const pending = items.filter((i) => i.status === 'queued' || i.status === 'uploading').length;
  const done = items.filter((i) => i.status === 'done').length;

  return (
    <Ctx.Provider value={{ open, enqueue }}>
      {children}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) enqueue(files);
          e.target.value = '';
        }}
      />

      {dragging && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-ink/55 p-8 backdrop-blur-sm animate-fade">
          <div className="flex h-full w-full flex-col items-center justify-center gap-4 rounded-[28px] border-2 border-dashed border-white/40">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10">
              <svg viewBox="0 0 24 24" className="h-7 w-7 text-white" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 15v3.2A1.8 1.8 0 0 0 5.8 20h12.4A1.8 1.8 0 0 0 20 18.2V15" strokeLinecap="round" />
              </svg>
            </div>
            <div className="text-[17px] font-medium text-white">松开即可上传</div>
            <div className="text-[13px] text-white/60">支持 JPG / PNG / GIF / WebP / AVIF</div>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="fixed bottom-6 right-6 z-[100] w-[350px] animate-scale-in overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_20px_60px_-20px_rgba(20,20,30,0.35)]">
          <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
            <div className="flex items-center gap-2 text-[13px] font-medium">
              {pending > 0 ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-accent/25 border-t-accent" />
              ) : (
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent-soft text-accent">
                  <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3.5 8.4l3 3 6-6.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              )}
              {pending > 0 ? '正在上传' : '上传完成'}
              <span className="text-muted">·</span>
              <span className="text-muted">{done}/{items.length}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCollapsed((v) => !v)}
                className="rounded-md p-1 text-muted hover:bg-black/5 hover:text-ink"
                aria-label="折叠"
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d={collapsed ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                onClick={() => {
                  itemsRef.current.forEach((i) => URL.revokeObjectURL(i.preview));
                  commit([]);
                }}
                className="rounded-md p-1 text-muted hover:bg-black/5 hover:text-ink"
                aria-label="关闭"
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>

          {!collapsed && (
            <div className="max-h-[280px] overflow-y-auto p-2">
              {items.map((it) => (
                <div key={it.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-black/[0.02]">
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#f0eee9]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.preview} alt="" className="h-full w-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium">{it.file.name}</div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#eeece7]">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            it.status === 'error' ? 'bg-danger' : it.status === 'done' ? 'bg-[#2f9e6f]' : 'bg-accent'
                          }`}
                          style={{ width: `${it.progress}%` }}
                        />
                      </div>
                      <span className="shrink-0 text-[10.5px] tabular-nums text-muted">
                        {it.status === 'error' ? '失败' : it.status === 'done' ? formatBytes(it.file.size) : `${it.progress}%`}
                      </span>
                    </div>
                    {it.status === 'error' && it.message && (
                      <div className="mt-1 truncate text-[10.5px] text-danger">{it.message}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}

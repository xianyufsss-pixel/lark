'use client';

import { useEffect, useState } from 'react';
import { useWorkspace } from './Workspace';
import { toast } from '@/lib/toast';
import { formatBytes, formatDate, cn } from '@/lib/utils';
import { ShareDialog } from './ShareDialog';
import { withOrigin } from '@/lib/link';
import type { ApiImage } from '@/lib/types';

type Format = 'url' | 'markdown' | 'html' | 'bbcode';

const FORMAT_LABEL: Record<Format, string> = {
  url: '直链',
  markdown: 'Markdown',
  html: 'HTML',
  bbcode: 'BBCode',
};

export function ImageDrawer({
  image,
  onClose,
  onChanged,
}: {
  image: ApiImage | null;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const { albums } = useWorkspace();
  const [format, setFormat] = useState<Format>('url');
  const [filename, setFilename] = useState('');
  const [saving, setSaving] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [tagText, setTagText] = useState('');

  useEffect(() => {
    if (image) {
      setFormat('url');
      setFilename(image.filename);
      setTagText((image.tags ?? []).join(', '));
    }
  }, [image]);

  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [image, onClose]);

  if (!image) return null;

  const text = image.links[format];

  async function copy() {
    try {
      await navigator.clipboard.writeText(withOrigin(text));
      toast(`${FORMAT_LABEL[format]}已复制`);
    } catch {
      toast('复制失败', 'error');
    }
  }

  async function patch(body: Record<string, unknown>, successMsg: string) {
    setSaving(true);
    try {
      const res = await fetch(`/api/v2/images/${image!.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.status !== 'success') {
        toast(json.message || '保存失败', 'error');
        return;
      }
      toast(successMsg);
      await onChanged();
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm('将这张图片移入回收站？')) return;
    const res = await fetch(`/api/v2/images/${image!.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status === 'success') {
      toast('已移入回收站');
      onClose();
      await onChanged();
    } else {
      toast(json.message || '删除失败', 'error');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button className="absolute inset-0 bg-ink/35 backdrop-blur-[2px] animate-fade" onClick={onClose} aria-label="关闭" />

      <aside className="animate-slide-in relative flex h-full w-full max-w-[460px] flex-col border-l border-line bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <span className="text-[13px] font-medium">图片详情</span>
          <div className="flex items-center gap-1">
            <a
              href={image.public_url}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg px-2 py-1.5 text-[12px] text-ink-soft transition hover:bg-black/5"
            >
              新窗口打开
            </a>
            <button onClick={onClose} className="rounded-lg p-1.5 text-muted transition hover:bg-black/5 hover:text-ink">
              <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="bg-[#111114] px-4 py-4">
            <div className="flex h-[38vh] max-h-[400px] min-h-[220px] w-full items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.public_url}
                alt={image.filename}
                className="block h-full w-full rounded-lg object-contain"
              />
            </div>
          </div>

          <div className="space-y-5 p-5">
            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">文件名</label>
              <div className="flex gap-2">
                <input
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  className="input h-9 text-[12.5px]"
                />
                <button
                  onClick={() => void patch({ filename }, '已重命名')}
                  disabled={saving || !filename.trim() || filename === image.filename}
                  className="btn-outline h-9 shrink-0 px-3 text-[12px]"
                >
                  保存
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-[11.5px] font-medium text-muted">外链地址</label>
                <div className="flex gap-0.5 rounded-lg bg-[#f0eee9] p-0.5">
                  {(Object.keys(FORMAT_LABEL) as Format[]).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFormat(f)}
                      className={cn(
                        'rounded-md px-2 py-1 text-[10.5px] font-medium transition',
                        format === f ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink',
                      )}
                    >
                      {FORMAT_LABEL[f]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <div className="min-w-0 flex-1 rounded-xl border border-line bg-[#faf9f5] px-3 py-2.5">
                  <p className="truncate font-mono text-[11.5px] text-ink-soft">{text}</p>
                </div>
                <button onClick={copy} className="btn-primary h-auto shrink-0 px-3.5">
                  复制
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-line bg-[#fbfaf7] p-3.5 text-[12px]">
              <Meta label="尺寸" value={`${image.width} × ${image.height}`} />
              <Meta label="大小" value={formatBytes(image.size)} />
              <Meta label="格式" value={image.extension.toUpperCase()} />
              <Meta label="上传时间" value={formatDate(image.created_at)} />
              <Meta label="公开访问" value={image.is_public ? '是' : '否（需登录）'} />
              <Meta label="MD5" value={image.md5.slice(0, 10) + '…'} mono />
            </div>

            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">所属相册</label>
              <select
                value={image.album_id ?? ''}
                onChange={(e) =>
                  void patch(
                    { album_id: e.target.value ? Number(e.target.value) : null },
                    '已移动到相册',
                  )
                }
                className="input h-9 text-[12.5px]"
              >
                <option value="">未归类</option>
                {albums.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">标签</label>
              <div className="flex gap-2">
                <input
                  value={tagText}
                  onChange={(e) => setTagText(e.target.value)}
                  className="input h-9 text-[12.5px]"
                  placeholder="逗号分隔，最多 8 个"
                />
                <button
                  onClick={() => void patch({ tags: tagText }, '标签已更新')}
                  disabled={saving}
                  className="btn-outline h-9 shrink-0 px-3 text-[12px]"
                >
                  保存
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-line px-3.5 py-3">
              <div>
                <div className="text-[12.5px] font-medium">公开访问</div>
                <div className="mt-0.5 text-[11px] text-muted">关闭后仅自己登录可见</div>
              </div>
              <button
                onClick={() => void patch({ is_public: !image.is_public }, image.is_public ? '已设为私有' : '已设为公开')}
                className={cn(
                  'relative h-[22px] w-[38px] rounded-full transition',
                  image.is_public ? 'bg-accent' : 'bg-[#d9d6cd]',
                )}
                aria-label="切换公开状态"
              >
                <span
                  className={cn(
                    'absolute top-[3px] h-4 w-4 rounded-full bg-white shadow-sm transition-all',
                    image.is_public ? 'left-[19px]' : 'left-[3px]',
                  )}
                />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-line px-5 py-3.5">
          <a href={image.public_url} download className="btn-outline flex-1">
            下载
          </a>
          <button onClick={() => setShareOpen(true)} className="btn-outline flex-1">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="3.5" r="1.8" />
              <circle cx="4" cy="8" r="1.8" />
              <circle cx="12" cy="12.5" r="1.8" />
              <path d="M5.6 7.1l4.8-2.7M5.6 8.9l4.8 2.7" strokeLinecap="round" />
            </svg>
            分享
          </button>
          <button onClick={remove} className="btn flex-1 border border-danger/25 bg-danger-soft text-danger hover:bg-danger/10">
            移入回收站
          </button>
        </div>
      </aside>

      <ShareDialog
        open={shareOpen}
        imageId={image.id}
        filename={image.filename}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}

function Meta({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[10.5px] text-muted">{label}</div>
      <div className={cn('mt-0.5 text-[11.5px] text-ink-soft', mono && 'font-mono')}>{value}</div>
    </div>
  );
}

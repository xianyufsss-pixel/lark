'use client';

import { useEffect, useState } from 'react';
import { useWorkspace } from './Workspace';
import { toast } from '@/lib/toast';
import { formatBytes, formatDate, cn } from '@/lib/utils';
import { ShareDialog } from './ShareDialog';
import { QrCode, downloadQrCode } from './QrCode';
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
  const [qrOpen, setQrOpen] = useState(false);
  const [similarOpen, setSimilarOpen] = useState(false);
  const [similar, setSimilar] = useState<{ id: number; filename: string; url: string; similarity: number }[]>([]);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [tagText, setTagText] = useState('');
  const [descText, setDescText] = useState('');
  const [smartBusy, setSmartBusy] = useState(false);
  const [reprocOpen, setReprocOpen] = useState(false);
  const [reprocBusy, setReprocBusy] = useState(false);
  const [reprocPreset, setReprocPreset] = useState('');
  const [reprocWidth, setReprocWidth] = useState('');
  const [reprocFormat, setReprocFormat] = useState('webp');
  const [reprocGray, setReprocGray] = useState(false);
  const [polishBusy, setPolishBusy] = useState(false);
  const [polishStyle, setPolishStyle] = useState('enhance');

  async function loadSimilar() {
    if (!image) return;
    setSimilarOpen(true);
    setSimilarLoading(true);
    try {
      const res = await fetch(`/api/v2/images/${image.id}/similar`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setSimilar(json.data.data);
    } finally {
      setSimilarLoading(false);
    }
  }

  async function reprocess() {
    if (!image) return;
    const payload: Record<string, unknown> = { f: reprocFormat };
    if (reprocPreset) payload.p = reprocPreset;
    if (!reprocPreset && reprocWidth) payload.w = Number(reprocWidth);
    if (!reprocPreset && reprocGray) payload.gray = 1;
    if (!reprocPreset && !reprocWidth && reprocFormat === image.extension && !reprocGray) {
      return toast('请选择尺寸预设、目标宽度或效果', 'error');
    }
    setReprocBusy(true);
    try {
      const res = await fetch(`/api/v2/images/${image.id}/reprocess`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '重新处理失败');
      toast('已生成处理版本，原图保留不变');
      setReprocOpen(false);
      await onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : '重新处理失败', 'error');
    } finally {
      setReprocBusy(false);
    }
  }

  async function polish() {
    if (!image) return;
    setPolishBusy(true);
    try {
      const res = await fetch(`/api/v2/images/${image.id}/polish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ style: polishStyle }),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '润色失败');
      toast('AI 润色完成，已生成新图片（原图保留）');
      await onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : '润色失败', 'error');
    } finally {
      setPolishBusy(false);
    }
  }

  async function replace(file: File) {
    if (!image) return;
    if (!window.confirm('用新文件替换这张图？相册、标签、分享链接都保持不变。')) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/v2/images/${image.id}/content`, { method: 'PUT', body: fd });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '替换失败');
      toast(json.data.link_changed ? '已替换，格式变化导致链接更新' : '已替换，链接保持不变');
      await onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : '替换失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (image) {
      setFormat('url');
      setFilename(image.filename);
      setTagText((image.tags ?? []).join(', '));
      setDescText(image.description || '');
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

  async function applySmartTags() {
    if (!image) return;
    setSmartBusy(true);
    try {
      const res = await fetch('/api/v2/images/ai-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: image.id }),
      });
      const json = await res.json();
      if (json.status !== 'success') {
        toast(json.message || 'AI 生成失败', 'error');
        return;
      }
      const suggestions: string[] = json.data?.tags ?? [];
      const description: string = json.data?.description ?? '';
      if (!suggestions.length && !description) {
        toast('没有生成结果');
        return;
      }
      if (suggestions.length) {
        const existing = new Set(tagText.split(/[,，]/).map((t) => t.trim()).filter(Boolean));
        const merged = [...existing, ...suggestions.filter((t) => !existing.has(t))].slice(0, 8);
        setTagText(merged.join(', '));
        await patch({ tags: merged }, 'AI 标签已生成');
      }
      if (description) {
        setDescText(description);
        await patch({ description }, 'AI 描述已生成');
      }
      await onChanged();
    } finally {
      setSmartBusy(false);
    }
  }

  async function patchAlbumCover() {
    if (!image?.album_id) return;
    const res = await fetch(`/api/v2/albums/${image.album_id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cover_image_id: image.id }),
    });
    const json = await res.json();
    if (json.status === 'success') toast('已设为相册封面');
    else toast(json.message || '设置失败', 'error');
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
                <button
                  onClick={() => setQrOpen(true)}
                  className="btn-outline h-auto shrink-0 px-3"
                  title="生成二维码"
                >
                  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor">
                    <path d="M2 2h5v5H2V2Zm1.5 1.5v2h2v-2h-2ZM9 2h5v5H9V2Zm1.5 1.5v2h2v-2h-2ZM2 9h5v5H2V9Zm1.5 1.5v2h2v-2h-2ZM9 9h2v2H9V9Zm3 0h2v2h-2V9Zm-3 3h2v2H9v-2Zm3 0h2v2h-2v-2Z" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-line bg-[#fbfaf7] p-3.5 text-[12px]">
              <Meta label="尺寸" value={`${image.width} × ${image.height}`} />
              <Meta label="大小" value={formatBytes(image.size)} />
              <Meta label="格式" value={image.extension.toUpperCase()} />
              <Meta label="上传时间" value={formatDate(image.created_at)} />
              <Meta label="公开访问" value={image.is_public ? '是' : '否（需登录）'} />
              <Meta label="访问次数" value={`${image.views ?? 0} 次`} />
              <Meta label="MD5" value={image.md5.slice(0, 10) + '…'} mono />
            </div>

            {image.exif && Object.keys(image.exif).length > 0 && (
              <div className="rounded-xl border border-line bg-[#fbfaf7] p-3.5">
                <div className="mb-2.5 flex items-center gap-1.5 text-[12px] font-medium">
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="2" y="4" width="12" height="9" rx="1.6" />
                    <circle cx="8" cy="8.5" r="2.3" />
                    <path d="M5.5 4l.6-1.2h3.8L10.5 4" strokeLinecap="round" />
                  </svg>
                  拍摄信息
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[11.5px]">
                  {image.exif.camera && <Meta label="相机" value={image.exif.camera} />}
                  {image.exif.lens && <Meta label="镜头" value={image.exif.lens} />}
                  {image.exif.iso && <Meta label="ISO" value={String(image.exif.iso)} />}
                  {image.exif.aperture && <Meta label="光圈" value={image.exif.aperture} />}
                  {image.exif.shutter && <Meta label="快门" value={image.exif.shutter} />}
                  {image.exif.focalLength && <Meta label="焦距" value={image.exif.focalLength} />}
                  {image.exif.takenAt && <Meta label="拍摄时间" value={new Date(image.exif.takenAt).toLocaleString('zh-CN')} />}
                  {image.exif.lat !== undefined && image.exif.lng !== undefined && (
                    <Meta label="GPS" value={`${image.exif.lat.toFixed(4)}, ${image.exif.lng.toFixed(4)}`} />
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">所属相册</label>
              <div className="flex gap-2">
                <select
                  value={image.album_id ?? ''}
                  onChange={(e) =>
                    void patch(
                      { album_id: e.target.value ? Number(e.target.value) : null },
                      '已移动到相册',
                    )
                  }
                  className="input h-9 min-w-0 flex-1 text-[12.5px]"
                >
                  <option value="">未归类</option>
                  {albums.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                {image.album_id && (
                  <button
                    onClick={() => void patchAlbumCover()}
                    className="btn-outline h-9 shrink-0 px-2.5 text-[12px]"
                    title="将这张图片设为相册封面"
                  >
                    设为封面
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">备注</label>
              <textarea
                value={descText}
                onChange={(e) => setDescText(e.target.value)}
                rows={2}
                maxLength={500}
                className="input w-full resize-none py-2 text-[12.5px]"
                placeholder="给这张图写点备注…"
              />
              <button
                onClick={() => void patch({ description: descText }, '备注已保存')}
                disabled={saving || descText === (image.description || '')}
                className="btn-outline mt-1.5 h-8 px-3 text-[12px] disabled:opacity-50"
              >
                保存备注
              </button>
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
                  onClick={() => void applySmartTags()}
                  disabled={smartBusy}
                  className="btn-outline h-9 shrink-0 px-2.5 text-[12px]"
                  title="用 AI 识别图片内容，自动生成标签和描述"
                >
                  {smartBusy ? '生成中…' : 'AI 生成'}
                </button>
                <button
                  onClick={() => void patch({ tags: tagText }, '标签已更新')}
                  disabled={saving}
                  className="btn-outline h-9 shrink-0 px-3 text-[12px]"
                >
                  保存
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">AI 润色</label>
              <p className="mb-2 text-[10.5px] leading-relaxed text-muted">
                用 AI 按风格重新生成图片，另存为新图，原图不变。
              </p>
              <div className="flex gap-2">
                <select value={polishStyle} onChange={(e) => setPolishStyle(e.target.value)} className="input h-9 flex-1 text-[12px]">
                  <option value="enhance">画质增强</option>
                  <option value="warm">暖色调</option>
                  <option value="cool">冷色调</option>
                  <option value="vintage">复古胶片</option>
                </select>
                <button onClick={() => void polish()} disabled={polishBusy} className="btn-primary h-9 shrink-0 px-3 text-[12px] disabled:opacity-50">
                  {polishBusy ? '润色中…' : '开始润色'}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-muted">重新处理</label>
              <p className="mb-2 text-[10.5px] leading-relaxed text-muted">
                对原图应用缩放 / 格式转换 / 去色，生成新版本，原图保留不动。
              </p>
              {!reprocOpen ? (
                <button onClick={() => setReprocOpen(true)} className="btn-outline h-9 px-3 text-[12px]">
                  重新处理…
                </button>
              ) : (
                <div className="space-y-2 rounded-xl border border-line p-3">
                  <div className="flex gap-2">
                    <select value={reprocPreset} onChange={(e) => setReprocPreset(e.target.value)} className="input h-9 flex-1 text-[12px]">
                      <option value="">自定义宽度…</option>
                      <option value="thumb">缩略图 480px</option>
                      <option value="sm">小图 828px</option>
                      <option value="md">中图 1280px</option>
                      <option value="lg">大图 1920px</option>
                    </select>
                    {!reprocPreset && (
                      <input
                        value={reprocWidth}
                        onChange={(e) => setReprocWidth(e.target.value.replace(/\D/g, ''))}
                        className="input h-9 w-[110px] text-[12px]"
                        placeholder="宽度 px"
                      />
                    )}
                  </div>
                  <div className="flex gap-2">
                    <select value={reprocFormat} onChange={(e) => setReprocFormat(e.target.value)} className="input h-9 flex-1 text-[12px]">
                      <option value="webp">WebP</option>
                      <option value="jpeg">JPEG</option>
                      <option value="png">PNG</option>
                      <option value="avif">AVIF</option>
                    </select>
                    {!reprocPreset && (
                      <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 text-[12px]">
                        <input type="checkbox" checked={reprocGray} onChange={(e) => setReprocGray(e.target.checked)} className="h-3.5 w-3.5 accent-[#5b54ff]" />
                        去色
                      </label>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => void reprocess()} disabled={reprocBusy} className="btn-primary h-8 flex-1 px-3 text-[12px] disabled:opacity-50">
                      {reprocBusy ? '处理中…' : '生成新版本'}
                    </button>
                    <button onClick={() => setReprocOpen(false)} className="btn-ghost h-8 px-3 text-[12px]">
                      取消
                    </button>
                  </div>
                </div>
              )}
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
          <label className="btn-outline flex-1 cursor-pointer text-center">
            替换
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void replace(f);
              }}
            />
          </label>
          <button onClick={() => void loadSimilar()} className="btn-outline flex-1" title="以图搜图">
            <svg viewBox="0 0 16 16" className="mx-auto h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5L14 14" strokeLinecap="round" />
            </svg>
            相似
          </button>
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

      {qrOpen && image && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-5 backdrop-blur-sm animate-fade"
          onClick={() => setQrOpen(false)}
        >
          <div
            className="animate-scale-in rounded-2xl border border-line bg-surface p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[15px] font-semibold">扫码打开图片</h3>
            <p className="mt-1 text-[11.5px] text-muted">手机扫码即可查看或保存这张图片</p>
            <div className="mt-4 rounded-xl bg-white p-3">
              <QrCode text={image.links.url} size={200} />
            </div>
            <p className="mt-3 max-w-[200px] truncate font-mono text-[10.5px] text-muted">{image.links.url}</p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => void downloadQrCode(image.links.url, `qr-${image.filename.replace(/\.[^.]+$/, '')}.png`)}
                className="btn-outline h-9 flex-1 text-[12.5px]"
              >
                下载二维码
              </button>
              <button onClick={() => setQrOpen(false)} className="btn-primary h-9 flex-1 text-[12.5px]">
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {similarOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-5 backdrop-blur-sm animate-fade"
          onClick={() => setSimilarOpen(false)}
        >
          <div
            className="w-full max-w-[520px] animate-scale-in rounded-2xl border border-line bg-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold">相似图片</h3>
              <button onClick={() => setSimilarOpen(false)} className="rounded-lg p-1 text-muted hover:bg-black/5">✕</button>
            </div>
            <p className="mt-1 text-[11.5px] text-muted">基于感知哈希（dHash）在本地计算，相似度越高越接近。</p>
            {similarLoading ? (
              <p className="py-12 text-center text-[12.5px] text-muted">分析中…</p>
            ) : similar.length === 0 ? (
              <p className="py-12 text-center text-[12.5px] text-muted">没有找到相似图片</p>
            ) : (
              <div className="mt-4 grid max-h-[360px] grid-cols-3 gap-3 overflow-y-auto">
                {similar.map((s) => (
                  <div key={s.id} className="group overflow-hidden rounded-lg border border-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.url + '?p=thumb'} alt={s.filename} className="aspect-square w-full object-cover" />
                    <div className="p-1.5 text-center text-[10.5px] text-muted">
                      <div className="truncate">{s.filename}</div>
                      <div className="text-accent">{s.similarity}% 相似</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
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

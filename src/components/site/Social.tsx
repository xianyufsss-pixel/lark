'use client';

import { useState } from 'react';
import { toast } from '@/lib/toast';

const REASONS: { value: string; label: string }[] = [
  { value: 'copyright', label: '侵犯版权' },
  { value: 'porn', label: '色情低俗' },
  { value: 'violence', label: '暴力血腥' },
  { value: 'spam', label: '广告或垃圾信息' },
  { value: 'other', label: '其他' },
];

export function ReportDialog({
  imageId,
  onClose,
}: {
  imageId: number;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('copyright');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      const res = await fetch(`/api/v2/explore/${imageId}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, detail }),
      });
      const json = await res.json();
      if (!res.ok || json.status === 'error') throw new Error(json.message || '提交失败');
      toast('已收到举报，管理员会尽快处理');
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : '提交失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-4" role="dialog">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-[420px] rounded-2xl border border-line bg-surface p-5 shadow-2xl">
        <h3 className="text-[15px] font-semibold">举报这张图片</h3>
        <p className="mt-1 text-[11.5px] text-muted">我们会核查后处理，重复举报不会加快进度。</p>

        <div className="mt-4 grid grid-cols-2 gap-1.5">
          {REASONS.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setReason(r.value)}
              className={`rounded-lg border px-2.5 py-2 text-[12px] transition ${
                r.value === 'other' ? 'col-span-2' : ''
              } ${
                reason === r.value
                  ? 'border-accent/60 bg-accent-soft text-accent'
                  : 'border-line text-ink-soft hover:bg-black/[0.03]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <textarea
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
          rows={3}
          placeholder="补充说明（可选）"
          className="mt-3 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] outline-none focus:border-accent/50"
        />

        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="btn-ghost h-9 px-3.5 text-[12.5px]">
            取消
          </button>
          <button onClick={() => void submit()} disabled={busy} className="btn-primary h-9 px-4 text-[12.5px]">
            {busy ? '提交中…' : '提交举报'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LikeButton({
  imageId,
  initialCount = 0,
  initialLiked = false,
  compact = false,
}: {
  imageId: number;
  initialCount?: number;
  initialLiked?: boolean;
  compact?: boolean;
}) {
  const [liked, setLiked] = useState(initialLiked);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);

  async function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v2/explore/${imageId}/like`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok || json.status === 'error') throw new Error(json.message || '操作失败');
      setLiked(json.data.liked);
      setCount(json.data.count);
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={`inline-flex items-center gap-1 rounded-full transition ${
        compact ? 'px-1.5 py-0.5' : 'px-2.5 py-1.5'
      } ${liked ? 'text-[#e2566d]' : 'text-white/85 hover:text-white'}`}
      title={liked ? '取消喜欢' : '喜欢'}
    >
      <svg viewBox="0 0 24 24" className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7">
        <path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z" strokeLinejoin="round" />
      </svg>
      <span className={`tabular-nums ${compact ? 'text-[10px]' : 'text-[12px]'}`}>{count}</span>
    </button>
  );
}

export function ReportEntry({ imageId, label = '举报' }: { imageId: number; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[11.5px] text-muted transition hover:text-ink"
      >
        {label}
      </button>
      {open && <ReportDialog imageId={imageId} onClose={() => setOpen(false)} />}
    </>
  );
}

'use client';

import { useState } from 'react';
import { toast } from '@/lib/toast';
import { Modal } from './admin/ui';

type Mode = 'share' | 'signed';

const EXPIRY = [
  { value: 0, label: '长期有效' },
  { value: 86400, label: '1 天' },
  { value: 7 * 86400, label: '7 天' },
  { value: 30 * 86400, label: '30 天' },
];

export function ShareDialog({
  open,
  imageId,
  filename,
  onClose,
}: {
  open: boolean;
  imageId: number;
  filename: string;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>('share');
  const [password, setPassword] = useState('');
  const [expiresIn, setExpiresIn] = useState(0);
  const [maxViews, setMaxViews] = useState(0);
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);

  function reset() {
    setResult('');
    setPassword('');
    setExpiresIn(0);
    setMaxViews(0);
    setMode('share');
  }

  async function submit() {
    setBusy(true);
    try {
      if (mode === 'signed') {
        const res = await fetch('/api/v2/sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_id: imageId, ttl: 86400 }),
        });
        const json = await res.json();
        if (json.status !== 'success') return toast(json.message || '生成失败', 'error');
        setResult(json.data.url);
      } else {
        const res = await fetch('/api/v2/shares', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_id: imageId,
            password: password || undefined,
            expires_in: expiresIn,
            max_views: maxViews,
          }),
        });
        const json = await res.json();
        if (json.status !== 'success') return toast(json.message || '创建失败', 'error');
        setResult(json.data.url);
        toast('分享链接已创建');
      }
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(result);
      toast('已复制到剪贴板');
    } catch {
      toast('复制失败，请手动选择', 'error');
    }
  }

  return (
    <Modal
      open={open}
      title={mode === 'share' ? '分享这张图片' : '生成签名链接'}
      onClose={() => {
        reset();
        onClose();
      }}
      onConfirm={result ? copy : submit}
      confirmText={result ? '复制链接' : busy ? '生成中…' : '生成链接'}
      busy={busy}
    >
      <div className="space-y-4">
        <div className="flex gap-1 rounded-lg bg-[#f0eee9] p-0.5">
          {([
            ['share', '分享页面'],
            ['signed', '签名直链'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setMode(key);
                setResult('');
              }}
              className={`flex-1 rounded-md px-2 py-1.5 text-[11.5px] font-medium transition ${
                mode === key ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <p className="text-[11.5px] leading-relaxed text-muted">
          {mode === 'share'
            ? '生成一个带浏览页面的链接，可设置密码、有效期与访问次数。私有图片也能通过该链接查看。'
            : '生成带过期时间的直链，适合开启防盗链后给外部站点引用。默认 24 小时有效。'}
        </p>

        {!result && mode === 'share' && (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] font-medium text-ink-soft">访问密码</span>
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="留空表示无密码"
                className="input"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-[11.5px] font-medium text-ink-soft">有效期</span>
                <select
                  value={expiresIn}
                  onChange={(e) => setExpiresIn(Number(e.target.value))}
                  className="input"
                >
                  {EXPIRY.map((e) => (
                    <option key={e.value} value={e.value}>
                      {e.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11.5px] font-medium text-ink-soft">访问上限</span>
                <input
                  type="number"
                  min={0}
                  value={maxViews}
                  onChange={(e) => setMaxViews(Math.max(0, Number(e.target.value) || 0))}
                  className="input"
                  placeholder="0 表示不限"
                />
              </label>
            </div>
          </div>
        )}

        {result && (
          <div className="rounded-xl border border-line bg-[#faf9f5] p-3">
            <div className="text-[10.5px] text-muted">{filename}</div>
            <p className="mt-1 break-all font-mono text-[11.5px] leading-relaxed text-ink-soft">{result}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

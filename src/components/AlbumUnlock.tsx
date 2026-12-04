'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function AlbumUnlock({ albumId, name }: { albumId: number; name: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/albums/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ album_id: albumId, password }),
      });
      const json = await res.json();
      if (json.status === 'success') {
        router.refresh();
      } else {
        setError(json.message || '密码不正确');
        setBusy(false);
      }
    } catch {
      setError('网络错误，请重试');
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
      <form onSubmit={submit} className="w-full max-w-[380px] rounded-2xl border border-line bg-surface p-8 shadow-sm">
        <div className="mx-auto mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-ink text-white">
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="4" y="9" width="12" height="8" rx="2" />
            <path d="M7 9V6.5a3 3 0 0 1 6 0V9" strokeLinecap="round" />
          </svg>
        </div>
        <h1 className="text-center text-[17px] font-semibold tracking-tight">{name}</h1>
        <p className="mt-1.5 text-center text-[12.5px] leading-relaxed text-muted">
          这个相册已加密，输入访问密码查看
        </p>

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="相册密码"
          autoFocus
          className="input mt-5"
        />

        {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}

        <button type="submit" disabled={busy} className="btn-primary mt-3 w-full">
          {busy ? '验证中…' : '查看相册'}
        </button>
      </form>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ShareUnlock({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/shares/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const json = await res.json();
      if (json.status !== 'success') {
        setError(json.message || '验证失败');
        return;
      }
      router.refresh();
    } catch {
      setError('网络异常，请重试');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-16 w-full max-w-[360px] p-6">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent">
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M6 9V7a4 4 0 1 1 8 0v2M5 9h10v7H5V9Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h1 className="mt-4 text-center text-[17px] font-semibold">该分享受密码保护</h1>
      <p className="mt-1 text-center text-[12.5px] text-muted">请输入分享者提供的密码</p>
      <input
        autoFocus
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="访问密码"
        className="input mt-5"
      />
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      <button type="submit" disabled={busy} className="btn-primary mt-4 w-full">
        {busy ? '验证中…' : '查看内容'}
      </button>
    </form>
  );
}

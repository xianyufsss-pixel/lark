'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Logo } from '@/components/Logo';

export function AuthCard({ siteName, title, desc, children }: {
  siteName: string;
  title: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-6 py-12">
      <div className="w-full max-w-[400px]">
        <Link href="/" className="mb-9 flex items-center gap-2.5">
          <Logo className="h-8 w-8" />
          <span className="text-[14px] font-semibold tracking-tight">{siteName}</span>
        </Link>

        <h1 className="text-[25px] font-semibold tracking-tight">{title}</h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{desc}</p>

        <div className="mt-7">{children}</div>

        <p className="mt-8 text-center text-[11.5px] text-muted">
          <Link href="/login" className="transition hover:text-ink">
            返回登录
          </Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotForm({ siteName }: { siteName: string }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const json = await res.json();
      if (!res.ok || json.status === 'error') {
        setError(json.message || '发送失败');
        return;
      }
      setSent(true);
    } catch {
      setError('网络异常，请稍后重试');
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthCard
        siteName={siteName}
        title="邮件已发出"
        desc={`如果 ${email} 已注册，你会收到一封含重置链接的邮件，30 分钟内有效。`}
      >
        <div className="rounded-xl border border-line bg-surface px-4 py-3.5 text-[12.5px] leading-relaxed text-ink-soft">
          没收到？先看垃圾邮件箱。仍然没有的话，确认邮箱是否输入正确，或联系管理员。
        </div>
        <Link href="/login" className="btn-primary mt-4 flex h-10 items-center justify-center text-[13px]">
          返回登录
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      siteName={siteName}
      title="找回密码"
      desc="填写注册邮箱，我们会发一封重置链接给你。"
    >
      <form onSubmit={submit} className="space-y-3.5">
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">邮箱</label>
          <input
            className="input"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </div>

        {error && (
          <div className="rounded-lg bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger">{error}</div>
        )}

        <button type="submit" disabled={loading} className="btn-primary h-11 w-full">
          {loading ? '发送中…' : '发送重置链接'}
        </button>
      </form>
    </AuthCard>
  );
}

export function ResetForm({ siteName, token }: { siteName: string; token: string }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirm) return setError('两次输入的密码不一致');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const json = await res.json();
      if (!res.ok || json.status === 'error') {
        setError(json.message || '重置失败');
        return;
      }
      setDone(true);
    } catch {
      setError('网络异常，请稍后重试');
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <AuthCard siteName={siteName} title="链接不完整" desc="重置链接缺少参数，请重新申请一封邮件。">
        <Link href="/forgot-password" className="btn-primary flex h-10 items-center justify-center text-[13px]">
          重新申请
        </Link>
      </AuthCard>
    );
  }

  if (done) {
    return (
      <AuthCard siteName={siteName} title="密码已重置" desc="现在可以用新密码登录了。">
        <Link href="/login" className="btn-primary flex h-10 items-center justify-center text-[13px]">
          去登录
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard siteName={siteName} title="设置新密码" desc="至少 8 位，建议包含数字与字母。">
      <form onSubmit={submit} className="space-y-3.5">
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">新密码</label>
          <input
            className="input"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="至少 8 位"
            autoComplete="new-password"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">确认密码</label>
          <input
            className="input"
            type="password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="再输入一次"
            autoComplete="new-password"
          />
        </div>

        {error && (
          <div className="rounded-lg bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger">{error}</div>
        )}

        <button type="submit" disabled={loading} className="btn-primary h-11 w-full">
          {loading ? '提交中…' : '重置密码'}
        </button>
      </form>
    </AuthCard>
  );
}

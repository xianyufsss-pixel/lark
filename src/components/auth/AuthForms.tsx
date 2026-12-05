'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Logo } from '@/components/Logo';
import { LangSwitch } from '@/components/site/LangSwitch';
import type { AuthDict, Lang } from '@/lib/i18n-shared';

export function AuthCard({ siteName, title, desc, children, lang = 'zh' }: {
  siteName: string;
  title: string;
  desc: string;
  children: React.ReactNode;
  lang?: Lang;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-6 py-12">
      <div className="w-full max-w-[400px]">
        <div className="mb-9 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo className="h-8 w-8" />
            <span className="text-[14px] font-semibold tracking-tight">{siteName}</span>
          </Link>
          <LangSwitch lang={lang} />
        </div>

        <h1 className="text-[25px] font-semibold tracking-tight">{title}</h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{desc}</p>

        <div className="mt-7">{children}</div>

        <p className="mt-8 text-center text-[11.5px] text-muted">
          <Link href="/login" className="transition hover:text-ink">
            {lang === 'zh' ? '返回登录' : 'Back to sign in'}
          </Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotForm({ siteName, lang = 'zh', a }: { siteName: string; lang?: Lang; a: AuthDict }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const isZh = lang === 'zh';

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
        setError(json.message || a.errSend);
        return;
      }
      setSent(true);
    } catch {
      setError(a.errNetwork);
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthCard
        siteName={siteName}
        lang={lang}
        title={isZh ? '邮件已发出' : 'Email sent'}
        desc={isZh
          ? `如果 ${email} 已注册，你会收到一封含重置链接的邮件，30 分钟内有效。`
          : `If ${email} is registered, you will receive a reset link valid for 30 minutes.`}
      >
        <div className="rounded-xl border border-line bg-surface px-4 py-3.5 text-[12.5px] leading-relaxed text-ink-soft">
          {isZh
            ? '没收到？先看垃圾邮件箱。仍然没有的话，确认邮箱是否输入正确，或联系管理员。'
            : 'Did not receive it? Check your spam folder, verify the address, or contact the admin.'}
        </div>
        <Link href="/login" className="btn-primary mt-4 flex h-10 items-center justify-center text-[13px]">
          {a.backLogin}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      siteName={siteName}
      lang={lang}
      title={a.forgotTitle}
      desc={a.forgotDesc}
    >
      <form onSubmit={submit} className="space-y-3.5">
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">{a.email}</label>
          <input
            className="input"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={a.forgotPh}
            autoComplete="email"
          />
        </div>

        {error && (
          <div className="rounded-lg bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger">{error}</div>
        )}

        <button type="submit" disabled={loading} className="btn-primary h-11 w-full">
          {loading ? a.forgotSending : a.forgotSubmit}
        </button>
      </form>
    </AuthCard>
  );
}

export function ResetForm({ siteName, token, lang = 'zh', a }: { siteName: string; token: string; lang?: Lang; a: AuthDict }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const isZh = lang === 'zh';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirm) return setError(a.resetMismatch);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const json = await res.json();
      if (!res.ok || json.status === 'error') {
        setError(json.message || a.errOperation);
        return;
      }
      setDone(true);
    } catch {
      setError(a.errNetwork);
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <AuthCard
        siteName={siteName}
        lang={lang}
        title={isZh ? '链接不完整' : 'Incomplete link'}
        desc={isZh ? '重置链接缺少参数，请重新申请一封邮件。' : 'The reset link is missing parameters. Please request a new one.'}
      >
        <Link href="/forgot-password" className="btn-primary flex h-10 items-center justify-center text-[13px]">
          {isZh ? '重新申请' : 'Request again'}
        </Link>
      </AuthCard>
    );
  }

  if (done) {
    return (
      <AuthCard
        siteName={siteName}
        lang={lang}
        title={isZh ? '密码已重置' : 'Password reset'}
        desc={a.resetDone}
      >
        <Link href="/login" className="btn-primary flex h-10 items-center justify-center text-[13px]">
          {a.backLogin}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      siteName={siteName}
      lang={lang}
      title={a.resetTitle}
      desc={a.resetDesc}
    >
      <form onSubmit={submit} className="space-y-3.5">
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">{a.newPwd}</label>
          <input
            className="input"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={a.pwdPhRegister}
            autoComplete="new-password"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">{a.confirmPwd}</label>
          <input
            className="input"
            type="password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder={a.confirmPh}
            autoComplete="new-password"
          />
        </div>

        {error && (
          <div className="rounded-lg bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger">{error}</div>
        )}

        <button type="submit" disabled={loading} className="btn-primary h-11 w-full">
          {loading ? a.processing : a.resetSubmit}
        </button>
      </form>
    </AuthCard>
  );
}

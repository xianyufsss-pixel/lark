'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Logo } from '@/components/Logo';
import { LangSwitch } from '@/components/site/LangSwitch';
import { ThemeToggle } from '@/components/ThemeToggle';
import type { AuthDict } from '@/lib/i18n-shared';
import type { Lang } from '@/lib/i18n-shared';
import { fill } from '@/lib/i18n-shared';

export function LoginForm({
  siteName,
  siteDescription,
  allowRegister,
  emailVerify = false,
  inviteEnabled = false,
  lang = 'zh',
  a,
  oauth = [],
  oauthError = '',
}: {
  siteName: string;
  siteDescription: string;
  allowRegister: boolean;
  emailVerify?: boolean;
  inviteEnabled?: boolean;
  lang?: Lang;
  a: AuthDict;
  oauth?: { provider: string; label: string }[];
  oauthError?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [invite, setInvite] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [needTotp, setNeedTotp] = useState(false);
  const [totpCode, setTotpCode] = useState('');

  async function requestCode() {
    if (!email) return setError(a.errEmail);
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, purpose: 'register' }),
      });
      const json = await res.json();
      if (!res.ok || json.status === 'error') {
        setError(json.message || a.errSend);
        return;
      }
      setCooldown(60);
      const timer = setInterval(() => {
        setCooldown((c) => {
          if (c <= 1) {
            clearInterval(timer);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    } catch {
      setError(a.errNetwork);
    } finally {
      setSending(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, name, code, invite }),
      });
      const json = await res.json();
      if (json.status === 'totp_required') {
        setNeedTotp(true);
        setError('');
        return;
      }
      if (!res.ok || json.status === 'error') {
        setError(json.message || a.errOperation);
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError(a.errNetwork);
    } finally {
      setLoading(false);
    }
  }

  async function startOAuth(provider: string) {
    setError('');
    try {
      const res = await fetch(`/api/auth/oauth/start?provider=${provider}`);
      const json = await res.json();
      if (json.status !== 'success' || !json.data?.url) {
        setError(json.message || '无法发起第三方登录');
        return;
      }
      window.location.href = json.data.url;
    } catch {
      setError('网络异常，请稍后重试');
    }
  }

  async function submitTotp(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, code: totpCode }),
      });
      const json = await res.json();
      if (!res.ok || json.status === 'error') {
        setError(json.message || a.errVerify);
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError(a.errNetwork);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* 品牌侧 */}
      <div className="relative hidden overflow-hidden bg-[#131318] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute -left-24 top-1/3 h-[520px] w-[520px] rounded-full opacity-60 blur-[90px]"
          style={{ background: 'radial-gradient(circle, #5b54ff 0%, rgba(91,84,255,0) 70%)' }}
        />
        <div
          className="pointer-events-none absolute -right-20 -top-24 h-[380px] w-[380px] rounded-full opacity-40 blur-[80px]"
          style={{ background: 'radial-gradient(circle, #ff8a5b 0%, rgba(255,138,91,0) 70%)' }}
        />

        <div className="relative flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Logo className="h-9 w-9" inverted />
            <span className="text-[15px] font-semibold tracking-wide">{siteName}</span>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle compact />
            <LangSwitch lang={lang} tone="dark" />
          </div>
        </div>

        <div className="relative">
          <h1 className="text-[42px] font-semibold leading-[1.2] tracking-tight">
            {a.brandTitleA}
            <br />
            {a.brandTitleB}
          </h1>
          <p className="mt-5 max-w-[38ch] text-[14px] leading-relaxed text-white/55">
            {siteDescription || a.brandDesc}
          </p>

          <div className="mt-10 flex flex-wrap gap-2">
            {a.features.map((f) => (
              <span
                key={f}
                className="rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-[12px] text-white/70"
              >
                {f}
              </span>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-3 text-[12px] text-white/35">
          <span className="h-1 w-1 rounded-full bg-white/40" />
          {a.brandFooter}
        </div>
      </div>

      {/* 表单侧 */}
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px] animate-fade-up">
          <div className="mb-8 flex items-center justify-between gap-3 lg:hidden">
            <div className="flex items-center gap-3">
              <Logo className="h-9 w-9" />
              <span className="text-[15px] font-semibold">{siteName}</span>
            </div>
            <LangSwitch lang={lang} />
          </div>

          <h2 className="text-[26px] font-semibold tracking-tight">
            {needTotp ? a.twoFaTitle : mode === 'login' ? a.welcome : a.create}
          </h2>
          <p className="mt-1.5 text-[13px] text-muted">
            {needTotp
              ? a.twoFaDesc
              : mode === 'login'
                ? a.welcomeDesc
                : a.createDesc}
          </p>

          {allowRegister && !needTotp && (
            <div className="mt-7 grid grid-cols-2 gap-1 rounded-xl bg-[#ebe9e3] p-1">
              {(['login', 'register'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setError('');
                  }}
                  className={`rounded-lg py-2 text-[13px] font-medium transition ${
                    mode === m ? 'bg-surface text-ink shadow-sm' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {m === 'login' ? a.tabLogin : a.tabRegister}
                </button>
              ))}
            </div>
          )}

          {needTotp ? (
            <form onSubmit={submitTotp} className="mt-8 space-y-4">
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">{a.twoFaCode}</label>
                <input
                  className="input text-center text-[20px] tracking-[0.4em]"
                  type="text"
                  required
                  autoFocus
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\s/g, '').toUpperCase().slice(0, 11))}
                  placeholder="000000"
                  autoComplete="one-time-code"
                />
                <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{a.twoFaHint}</p>
              </div>

              {error && (
                <div className="rounded-lg bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger">{error}</div>
              )}

              <button type="submit" disabled={loading || totpCode.length < 6} className="btn-primary h-11 w-full">
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-white/40 border-t-white" />
                    {a.twoFaVerifying}
                  </span>
                ) : (
                  a.twoFaSubmit
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNeedTotp(false);
                  setTotpCode('');
                  setError('');
                }}
                className="w-full text-center text-[11.5px] text-muted transition hover:text-ink"
              >
                {a.twoFaBack}
              </button>
            </form>
          ) : (
            <form onSubmit={submit} className={allowRegister ? 'mt-6 space-y-3.5' : 'mt-8 space-y-3.5'}>
              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">{a.nickname}</label>
                  <input
                    className="input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={a.nicknamePh}
                    autoComplete="nickname"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">{a.email}</label>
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

              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">{a.password}</label>
                <input
                  className="input"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? a.pwdPhRegister : a.pwdPhLogin}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
              </div>

              {mode === 'register' && inviteEnabled && (
                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">
                    {lang === 'zh' ? '邀请码' : 'Invite code'}
                  </label>
                  <input
                    className="input"
                    value={invite}
                    onChange={(e) => setInvite(e.target.value.toUpperCase())}
                    placeholder={lang === 'zh' ? '请输入邀请码' : 'Enter your invite code'}
                    autoComplete="off"
                  />
                </div>
              )}

              {mode === 'register' && emailVerify && (
                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">{a.emailCode}</label>
                  <div className="flex gap-2">
                    <input
                      className="input flex-1"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder={a.codePh}
                      inputMode="numeric"
                      maxLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => void requestCode()}
                      disabled={sending || cooldown > 0}
                      className="btn-outline h-[42px] shrink-0 px-3 text-[12px] disabled:opacity-50"
                    >
                      {cooldown > 0 ? fill(a.resend, { s: cooldown }) : sending ? a.sending : a.sendCode}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-lg bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger">{error}</div>
              )}

              {mode === 'login' && (
                <div className="flex justify-end">
                  <a href="/forgot-password" className="text-[11.5px] text-muted transition hover:text-ink">
                    {a.forgot}
                  </a>
                </div>
              )}

              <button type="submit" disabled={loading} className="btn-primary mt-1 h-11 w-full">
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-white/40 border-t-white" />
                    {a.processing}
                  </span>
                ) : mode === 'login' ? (
                  a.loginBtn
                ) : (
                  a.createBtn
                )}
              </button>
            </form>
          )}

          {!needTotp && (oauthError || oauth.length > 0) && (
            <div className="mt-6">
              {oauthError && (
                <p className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-[11.5px] text-danger">{oauthError}</p>
              )}
              {oauth.length > 0 && (
                <>
                  <div className="flex items-center gap-3">
                    <span className="h-px flex-1 bg-line" />
                    <span className="text-[11px] text-muted">{lang === 'zh' ? '或' : 'or'}</span>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                  <div className="mt-3 space-y-2">
                    {oauth.map((p) => (
                      <button
                        key={p.provider}
                        type="button"
                        onClick={() => void startOAuth(p.provider)}
                        className="btn-outline h-10 w-full text-[12.5px]"
                      >
                        {lang === 'zh' ? `使用 ${p.label} 登录` : `Sign in with ${p.label}`}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {!allowRegister && (
            <p className="mt-6 text-center text-[11.5px] leading-relaxed text-muted">{a.noRegister}</p>
          )}

          <p className="mt-8 text-center text-[11px] text-muted/80">
            {siteName} · {a.selfHosted}
          </p>
        </div>
      </div>
    </div>
  );
}

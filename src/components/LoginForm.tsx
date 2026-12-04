'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Logo } from '@/components/Logo';

export function LoginForm({
  siteName,
  siteDescription,
  allowRegister,
  emailVerify = false,
}: {
  siteName: string;
  siteDescription: string;
  allowRegister: boolean;
  emailVerify?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  async function requestCode() {
    if (!email) return setError('请先填写邮箱');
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
        setError(json.message || '发送失败');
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
      setError('网络异常，请稍后重试');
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
        body: JSON.stringify({ email, password, name, code }),
      });
      const json = await res.json();
      if (!res.ok || json.status === 'error') {
        setError(json.message || '操作失败，请重试');
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('网络异常，请稍后重试');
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

        <div className="relative flex items-center gap-3">
          <Logo className="h-9 w-9" inverted />
          <span className="text-[15px] font-semibold tracking-wide">{siteName}</span>
        </div>

        <div className="relative">
          <h1 className="text-[42px] font-semibold leading-[1.2] tracking-tight">
            图片，应该
            <br />
            握在自己手里。
          </h1>
          <p className="mt-5 max-w-[38ch] text-[14px] leading-relaxed text-white/55">
            {siteDescription ||
              '自建的图床与云端相册。图片存进自己的服务器或对象存储，链接稳定、格式可控，不再担心哪天公共图床突然关停。'}
          </p>

          <div className="mt-10 flex flex-wrap gap-2">
            {['多存储驱动', '参数化裁剪', '分享与防盗链', '开放 API'].map((t) => (
              <span
                key={t}
                className="rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-[12px] text-white/70"
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-3 text-[12px] text-white/35">
          <span className="h-1 w-1 rounded-full bg-white/40" />
          基于 Next.js 构建 · 数据完全本地化
        </div>
      </div>

      {/* 表单侧 */}
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px] animate-fade-up">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Logo className="h-9 w-9" />
            <span className="text-[15px] font-semibold">{siteName}</span>
          </div>

          <h2 className="text-[26px] font-semibold tracking-tight">
            {mode === 'login' ? '欢迎回来' : '创建账号'}
          </h2>
          <p className="mt-1.5 text-[13px] text-muted">
            {mode === 'login'
              ? '登录后管理你的图片与存储。'
              : '注册后即可获得默认存储空间。'}
          </p>

          {allowRegister && (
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
                  {m === 'login' ? '登录' : '注册'}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={submit} className={allowRegister ? 'mt-6 space-y-3.5' : 'mt-8 space-y-3.5'}>
            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">昵称</label>
                <input
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="怎么称呼你"
                  autoComplete="nickname"
                />
              </div>
            )}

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

            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">密码</label>
              <input
                className="input"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? '至少 8 位' : '••••••••'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>

            {mode === 'register' && emailVerify && (
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-ink-soft">邮箱验证码</label>
                <div className="flex gap-2">
                  <input
                    className="input flex-1"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="6 位数字"
                    inputMode="numeric"
                    maxLength={6}
                  />
                  <button
                    type="button"
                    onClick={() => void requestCode()}
                    disabled={sending || cooldown > 0}
                    className="btn-outline h-[42px] shrink-0 px-3 text-[12px] disabled:opacity-50"
                  >
                    {cooldown > 0 ? `${cooldown}s` : sending ? '发送中' : '获取验证码'}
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
                  忘记密码？
                </a>
              </div>
            )}

            <button type="submit" disabled={loading} className="btn-primary mt-1 h-11 w-full">
              {loading ? (
                <span className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-white/40 border-t-white" />
                  处理中
                </span>
              ) : mode === 'login' ? (
                '登录'
              ) : (
                '创建账号'
              )}
            </button>
          </form>

          {!allowRegister && (
            <p className="mt-6 text-center text-[11.5px] leading-relaxed text-muted">
              本站未开放注册，如需账号请联系管理员。
            </p>
          )}

          <p className="mt-8 text-center text-[11px] text-muted/80">
            {siteName} · 自托管图床
          </p>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/lib/toast';

type Status = { enabled: boolean; backupCodesLeft: number };

export function TwoFactorPanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // 开启流程
  const [secret, setSecret] = useState('');
  const [uri, setUri] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  // 关闭流程
  const [showDisable, setShowDisable] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v2/profile/totp');
      const json = await res.json();
      if (json.status === 'success') {
        setStatus({ enabled: !!json.data.enabled, backupCodesLeft: json.data.backup_codes_left ?? 0 });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function reset() {
    setSecret('');
    setUri('');
    setVerifyCode('');
    setBackupCodes(null);
    setShowDisable(false);
    setDisablePassword('');
    setDisableCode('');
  }

  async function beginSetup() {
    setBusy(true);
    try {
      const res = await fetch('/api/v2/profile/totp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '无法开始设置', 'error');
      setSecret(json.data.secret);
      setUri(json.data.uri);
    } finally {
      setBusy(false);
    }
  }

  async function confirmSetup() {
    if (verifyCode.length < 6) return toast('请输入 6 位动态码', 'error');
    setBusy(true);
    try {
      const res = await fetch('/api/v2/profile/totp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret, code: verifyCode }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '验证失败', 'error');
      setBackupCodes(json.data.backup_codes ?? []);
      toast('两步验证已开启');
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!disablePassword) return toast('请输入当前密码', 'error');
    setBusy(true);
    try {
      const res = await fetch('/api/v2/profile/totp', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: disablePassword, code: disableCode }),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '关闭失败', 'error');
      toast('两步验证已关闭');
      reset();
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label}已复制`);
    } catch {
      toast('复制失败，请手动选择', 'error');
    }
  }

  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[14px] font-medium">两步验证</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            登录时除密码外再要求动态码，显著提升账号安全性。
          </p>
        </div>
        {!loading && status && (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
              status.enabled ? 'bg-[#eeeeff] text-[#4b46e0]' : 'bg-[#efede7] text-muted'
            }`}
          >
            {status.enabled ? '已开启' : '未开启'}
          </span>
        )}
      </div>

      {/* 已开启：显示状态与关闭入口 */}
      {status?.enabled && !secret && !backupCodes && (
        <div className="mt-4">
          <p className="text-[12px] text-muted">剩余备用码：{status.backupCodesLeft} 个</p>
          {!showDisable ? (
            <button
              onClick={() => setShowDisable(true)}
              className="btn-outline mt-3 h-9 px-4 text-[12.5px]"
            >
              关闭两步验证
            </button>
          ) : (
            <div className="mt-4 space-y-3 rounded-xl border border-line bg-[#faf9f6] p-4">
              <div>
                <label className="mb-1.5 block text-[11.5px] font-medium text-muted">当前密码</label>
                <input
                  type="password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  className="input h-10"
                  placeholder="••••••••"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  动态码或备用码（可选）
                </label>
                <input
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value.toUpperCase())}
                  className="input h-10"
                  placeholder="留空则仅用密码关闭"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={() => void disable()} disabled={busy} className="btn-primary h-9 px-4 text-[12.5px]">
                  确认关闭
                </button>
                <button
                  onClick={() => setShowDisable(false)}
                  className="btn-ghost h-9 px-4 text-[12.5px] text-muted"
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 未开启：开始设置 */}
      {status && !status.enabled && !secret && !backupCodes && (
        <button onClick={() => void beginSetup()} disabled={busy} className="btn-outline mt-4 h-9 px-4 text-[12.5px]">
          {busy ? '生成中…' : '开启两步验证'}
        </button>
      )}

      {/* 设置中：展示密钥/二维码 + 验证 */}
      {secret && !backupCodes && (
        <div className="mt-4 space-y-4 rounded-xl border border-line bg-[#faf9f6] p-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(uri)}`}
                alt="验证器二维码"
                width={160}
                height={160}
                className="rounded-lg border border-line bg-white"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-medium text-muted">1. 用验证器 App 扫描二维码，或手动输入密钥</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-[#efede7] px-3 py-2 text-[12px] tracking-wide">
                  {secret}
                </code>
                <button
                  onClick={() => void copy(secret, '密钥')}
                  className="btn-outline h-9 shrink-0 px-3 text-[11.5px]"
                >
                  复制
                </button>
              </div>
              <a href={uri} className="mt-2 inline-block text-[11.5px] text-[#5b54ff] hover:underline">
                在验证器中打开链接 →
              </a>
            </div>
          </div>
          <div>
            <p className="text-[11.5px] font-medium text-muted">2. 输入验证器显示的 6 位动态码以确认开启</p>
            <div className="mt-2 flex gap-2">
              <input
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="input h-10 flex-1 text-center text-[18px] tracking-[0.35em]"
                placeholder="000000"
                inputMode="numeric"
                maxLength={6}
              />
              <button
                onClick={() => void confirmSetup()}
                disabled={busy || verifyCode.length < 6}
                className="btn-primary h-10 shrink-0 px-4 text-[12.5px]"
              >
                确认开启
              </button>
            </div>
          </div>
          <button onClick={reset} className="text-[11.5px] text-muted hover:text-ink">
            取消设置
          </button>
        </div>
      )}

      {/* 设置完成：展示一次性备用码 */}
      {backupCodes && (
        <div className="mt-4 space-y-3 rounded-xl border border-line bg-[#faf9f6] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] font-medium">请保存备用码</p>
            <button
              onClick={() => void copy(backupCodes.join('\n'), '备用码')}
              className="btn-outline h-8 px-3 text-[11.5px]"
            >
              复制全部
            </button>
          </div>
          <p className="text-[11.5px] leading-relaxed text-muted">
            验证器丢失时可用备用码登录。每个备用码仅能使用一次，请妥善离线保存。
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {backupCodes.map((c) => (
              <code key={c} className="rounded-lg bg-[#efede7] px-2 py-2 text-center text-[12px] tracking-wide">
                {c}
              </code>
            ))}
          </div>
          <button
            onClick={() => {
              setBackupCodes(null);
              void load();
            }}
            className="btn-primary h-9 px-4 text-[12.5px]"
          >
            我已保存
          </button>
        </div>
      )}
    </section>
  );
}

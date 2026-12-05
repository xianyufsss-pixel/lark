'use client';

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast';

/** 聚合登录：一个 OAuth 网关接入微信 / 支付宝 / 微博等平台 */
export function AggLoginPanel() {
  const [cfg, setCfg] = useState({ enabled: false, gateway: '', platform: 'weixin', id: '', secret: '' });
  const [secretSet, setSecretSet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v2/admin/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json.status !== 'success') return;
        const m = json.data;
        setCfg({
          enabled: m.oauth_agg_enabled === '1',
          gateway: m.oauth_agg_gateway || '',
          platform: m.oauth_agg_platform || 'weixin',
          id: m.oauth_agg_id || '',
          secret: '',
        });
        setSecretSet(m.oauth_agg_secret_set === '1');
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        oauth_agg_enabled: cfg.enabled,
        oauth_agg_gateway: cfg.gateway,
        oauth_agg_platform: cfg.platform,
        oauth_agg_id: cfg.id,
      };
      if (cfg.secret) body.oauth_agg_secret = cfg.secret;
      const res = await fetch('/api/v2/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || '保存失败');
      toast('聚合登录配置已保存');
    } catch (err) {
      toast(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="skeleton mt-4 h-[120px] rounded-xl" />;

  return (
    <section className="card p-5">
      <h2 className="text-[14px] font-medium">聚合登录（微信 / 支付宝 / 微博）</h2>
      <p className="mt-1 text-[12px] leading-relaxed text-muted">
        通过一个支持 OAuth2 的聚合登录网关接入国内平台。网关需提供 authorize / token / userinfo 三类接口。
      </p>
      <label className="mt-3 flex cursor-pointer items-center gap-2 text-[12.5px]">
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-[#5b54ff]" />
        启用聚合登录
      </label>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <input className="input h-9" value={cfg.gateway} onChange={(e) => setCfg({ ...cfg, gateway: e.target.value })} placeholder="网关地址，如 https://oauth.example.com" />
        <select className="input h-9" value={cfg.platform} onChange={(e) => setCfg({ ...cfg, platform: e.target.value })}>
          <option value="weixin">微信</option>
          <option value="alipay">支付宝</option>
          <option value="weibo">微博</option>
          <option value="qq">QQ</option>
        </select>
        <input className="input h-9" value={cfg.id} onChange={(e) => setCfg({ ...cfg, id: e.target.value })} placeholder="App ID（appid）" />
        <input type="password" className="input h-9" value={cfg.secret} onChange={(e) => setCfg({ ...cfg, secret: e.target.value })} placeholder={secretSet ? 'App Key 已设置（输入可修改）' : 'App Key（appkey）'} />
      </div>
      <p className="mt-2 text-[11px] text-muted">
        回调地址：<code className="font-mono">/api/auth/oauth/callback?provider=agg</code>
      </p>
      <button onClick={() => void save()} disabled={saving} className="btn-primary mt-3 h-9 px-4 text-[12.5px] disabled:opacity-50">
        {saving ? '保存中…' : '保存聚合登录配置'}
      </button>
    </section>
  );
}

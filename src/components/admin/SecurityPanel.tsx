'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { AggLoginPanel } from './AggLoginPanel';

type Block = { id: number; ip: string; reason: string; created_at: number };
type InviteRow = { id: number; code: string; used_by: number | null; used_at: number | null; expires_at: number | null; enabled: boolean; created_at: number };

type OAuthProviderCfg = { enabled: boolean; id: string; secret: string; issuer?: string };
type OAuthSettings = {
  github: OAuthProviderCfg;
  qq: OAuthProviderCfg;
  oidc: OAuthProviderCfg;
};

const EMPTY_OAUTH: OAuthSettings = {
  github: { enabled: false, id: '', secret: '' },
  qq: { enabled: false, id: '', secret: '' },
  oidc: { enabled: false, id: '', secret: '', issuer: '' },
};

export function SecurityPanel() {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [ip, setIp] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [oauth, setOauth] = useState<OAuthSettings>(EMPTY_OAUTH);
  const [oauthSecretSet, setOauthSecretSet] = useState<Record<string, boolean>>({});
  const [savingOauth, setSavingOauth] = useState(false);
  const [sms, setSms] = useState({ enabled: false, driver: 'demo', aliAk: '', aliSk: '', aliSign: '', aliTpl: '', txSid: '', txKey: '', txAppId: '', txSign: '', txTpl: '' });
  const [mod, setMod] = useState({
    driver: 'none',
    mode: 'async',
    reviewScore: 60,
    blockScore: 85,
    aliKey: '',
    aliSecret: '',
    aliRegion: 'cn-shanghai',
    txId: '',
    txKey: '',
    baiduKey: '',
    baiduSecret: '',
    mcKey: '',
  });
  const [modSecretSet, setModSecretSet] = useState({ ali: false, tx: false, baidu: false, mc: false });
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [lastGen, setLastGen] = useState<string[]>([]);
  const [genBusy, setGenBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v2/admin/ip-blocks', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setBlocks(json.data.data);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/v2/admin/settings', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') {
        const m = json.data;
        setOauth({
          github: { enabled: m.oauth_github_enabled === '1', id: m.oauth_github_id || '', secret: '' },
          qq: { enabled: m.oauth_qq_enabled === '1', id: m.oauth_qq_id || '', secret: '' },
          oidc: { enabled: m.oauth_oidc_enabled === '1', id: m.oauth_oidc_id || '', secret: '', issuer: m.oauth_oidc_issuer || '' },
        });
        setOauthSecretSet({
          github: m.oauth_github_secret_set === '1',
          qq: m.oauth_qq_secret_set === '1',
          oidc: m.oauth_oidc_secret_set === '1',
        });
        setSms({
          enabled: m.sms_enabled === '1',
          driver: m.sms_driver || 'demo',
          aliAk: '',
          aliSk: '',
          aliSign: m.sms_aliyun_sign || '',
          aliTpl: m.sms_aliyun_template || '',
          txSid: '',
          txKey: '',
          txAppId: m.sms_tencent_app_id || '',
          txSign: m.sms_tencent_sign || '',
          txTpl: m.sms_tencent_template || '',
        });
        setMod({
          driver: m.moderation_driver || 'none',
          mode: m.moderation_mode || 'async',
          reviewScore: Number(m.moderation_review_score) || 60,
          blockScore: Number(m.moderation_block_score) || 85,
          aliKey: m.moderation_aliyun_key || '',
          aliSecret: '',
          aliRegion: m.moderation_aliyun_region || 'cn-shanghai',
          txId: m.moderation_tencent_id || '',
          txKey: '',
          baiduKey: m.moderation_baidu_key || '',
          baiduSecret: '',
          mcKey: '',
        });
        setModSecretSet({
          ali: m.moderation_aliyun_secret_set === '1',
          tx: m.moderation_tencent_key_set === '1',
          baidu: m.moderation_baidu_secret_set === '1',
          mc: m.moderation_moderatecontent_key_set === '1',
        });
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
    void loadOAuth();
    void loadInvites();
  }, [load, loadOAuth]);

  const loadInvites = useCallback(async () => {
    try {
      const res = await fetch('/api/v2/admin/invites', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setInvites(json.data.data);
    } catch {
      /* ignore */
    }
  }, []);

  async function genInvites() {
    setGenBusy(true);
    try {
      const res = await fetch('/api/v2/admin/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: 5 }),
      });
      const json = await res.json();
      if (json.status === 'success') {
        setLastGen(json.data.created);
        await loadInvites();
      } else toast(json.message || '生成失败', 'error');
    } finally {
      setGenBusy(false);
    }
  }

  async function removeInvite(id: number) {
    const res = await fetch(`/api/v2/admin/invites?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status === 'success') {
      setInvites((rows) => rows.filter((r) => r.id !== id));
      toast('已删除');
    } else toast(json.message || '删除失败', 'error');
  }

  async function saveOAuth() {
    setSavingOauth(true);
    try {
      const body: Record<string, unknown> = {};
      for (const p of ['github', 'qq', 'oidc'] as const) {
        body[`oauth_${p}_enabled`] = oauth[p].enabled;
        body[`oauth_${p}_id`] = oauth[p].id;
        if (oauth[p].secret) body[`oauth_${p}_secret`] = oauth[p].secret;
      }
      body.oauth_oidc_issuer = oauth.oidc.issuer || '';
      body.sms_enabled = sms.enabled;
      body.sms_driver = sms.driver;
      if (sms.aliAk) body.sms_aliyun_ak = sms.aliAk;
      if (sms.aliSk) body.sms_aliyun_sk = sms.aliSk;
      if (sms.txSid) body.sms_tencent_sid = sms.txSid;
      if (sms.txKey) body.sms_tencent_key = sms.txKey;
      body.sms_aliyun_sign = sms.aliSign;
      body.sms_aliyun_template = sms.aliTpl;
      body.sms_tencent_app_id = sms.txAppId;
      body.sms_tencent_sign = sms.txSign;
      body.sms_tencent_template = sms.txTpl;
      body.moderation_driver = mod.driver;
      body.moderation_mode = mod.mode;
      body.moderation_review_score = mod.reviewScore;
      body.moderation_block_score = mod.blockScore;
      body.moderation_aliyun_key = mod.aliKey;
      body.moderation_aliyun_region = mod.aliRegion;
      body.moderation_tencent_id = mod.txId;
      if (mod.aliSecret) body.moderation_aliyun_secret = mod.aliSecret;
      if (mod.txKey) body.moderation_tencent_key = mod.txKey;
      body.moderation_baidu_key = mod.baiduKey;
      if (mod.baiduSecret) body.moderation_baidu_secret = mod.baiduSecret;
      body.moderation_moderatecontent_key = mod.mcKey;
      const res = await fetch('/api/v2/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '保存失败', 'error');
      toast('第三方登录配置已保存');
      void loadOAuth();
    } finally {
      setSavingOauth(false);
    }
  }

  function setProvider(key: keyof OAuthSettings, patch: Partial<OAuthProviderCfg>) {
    setOauth((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }

  async function add() {
    const value = ip.trim();
    if (!value) return toast('请填写 IP 或网段', 'error');
    const res = await fetch('/api/v2/admin/ip-blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip: value, reason }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '添加失败', 'error');
    setIp('');
    setReason('');
    toast('已加入黑名单');
    void load();
  }

  async function remove(id: number) {
    if (!window.confirm('解除这条封禁？')) return;
    const res = await fetch(`/api/v2/admin/ip-blocks?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '操作失败', 'error');
    toast('已解除封禁');
    void load();
  }

  return (
    <div className="space-y-5">
      <section className="card p-5">
        <h2 className="text-[14px] font-medium">IP 黑名单</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          被封禁的 IP 无法登录。支持精确 IP（如 1.2.3.4）或 CIDR 网段（如 192.168.1.0/24）。
          登录连续失败 8 次会自动锁定 15 分钟。
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-muted">IP / 网段</span>
            <input
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              placeholder="1.2.3.4 或 192.168.1.0/24"
              className="input h-10 w-[220px]"
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-[11px] text-muted">原因（可选）</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="例如：恶意刷量"
              className="input h-10"
            />
          </label>
          <button onClick={() => void add()} className="btn-primary h-10 px-4 text-[12.5px]">
            加入黑名单
          </button>
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3.5 text-[14px] font-medium">
          封禁列表 <span className="ml-1 text-[12px] text-muted">{blocks.length} 条</span>
        </div>
        {loading ? (
          <div className="p-5 text-[12.5px] text-muted">加载中…</div>
        ) : blocks.length === 0 ? (
          <div className="p-8 text-center text-[12.5px] text-muted">暂无封禁记录</div>
        ) : (
          <div className="divide-y divide-line-soft">
            {blocks.map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <div className="font-mono text-[12.5px] text-ink">{b.ip}</div>
                  <div className="mt-0.5 text-[11px] text-muted">
                    {b.reason || '无原因'} · {new Date(b.created_at).toLocaleString('zh-CN')}
                  </div>
                </div>
                <button
                  onClick={() => void remove(b.id)}
                  className="shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] text-danger hover:bg-danger-soft"
                >
                  解除
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">社会化登录</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          配置后登录页会显示第三方登录按钮。回调地址统一为 <code className="font-mono text-[11px]">/api/auth/oauth/callback?provider=xxx</code>，
          请在对应平台登记。OIDC 填写发行方地址（如 Keycloak/Authentik）。
        </p>
        <div className="mt-5 space-y-5">
          {(['github', 'qq', 'oidc'] as const).map((key) => {
            const cfg = oauth[key];
            const label = key === 'github' ? 'GitHub' : key === 'qq' ? 'QQ' : 'OIDC / SSO';
            return (
              <div key={key} className="rounded-xl border border-line bg-[#fbfaf7] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-medium">{label}</h3>
                  <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-muted">
                    <input
                      type="checkbox"
                      checked={cfg.enabled}
                      onChange={(e) => setProvider(key, { enabled: e.target.checked })}
                      className="accent-[#5b54ff]"
                    />
                    启用
                  </label>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input
                    value={cfg.id}
                    onChange={(e) => setProvider(key, { id: e.target.value })}
                    className="input h-9"
                    placeholder="Client ID"
                  />
                  <input
                    type="password"
                    value={cfg.secret}
                    onChange={(e) => setProvider(key, { secret: e.target.value })}
                    className="input h-9"
                    placeholder={oauthSecretSet[key] ? '已设置，留空不修改' : 'Client Secret'}
                  />
                  {key === 'oidc' && (
                    <input
                      value={cfg.issuer ?? ''}
                      onChange={(e) => setProvider(key, { issuer: e.target.value })}
                      className="input h-9 sm:col-span-2"
                      placeholder="Issuer，如 https://auth.example.com/realms/main"
                    />
                  )}
                </div>
              </div>
            );
          })}
          <button onClick={() => void saveOAuth()} disabled={savingOauth} className="btn-primary h-9 px-4 text-[12.5px]">
            {savingOauth ? '保存中…' : '保存配置'}
          </button>
        </div>
      </section>

      <section className="card p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[14px] font-medium">短信服务</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              用于手机验证码。演示模式不下发真实短信，验证码在服务端日志可见。
            </p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-muted">
            <input
              type="checkbox"
              checked={sms.enabled}
              onChange={(e) => setSms({ ...sms, enabled: e.target.checked })}
              className="accent-[#5b54ff]"
            />
            启用
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {(['demo', 'aliyun', 'tencent'] as const).map((d) => (
            <button
              key={d}
              onClick={() => setSms({ ...sms, driver: d })}
              className={`rounded-lg border px-3 py-1.5 text-[11.5px] transition ${
                sms.driver === d ? 'border-accent/40 bg-accent-soft text-accent' : 'border-line text-muted hover:text-ink'
              }`}
            >
              {d === 'demo' ? '演示' : d === 'aliyun' ? '阿里云' : '腾讯云'}
            </button>
          ))}
        </div>
        {sms.driver === 'aliyun' && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <input className="input h-9" value={sms.aliAk} onChange={(e) => setSms({ ...sms, aliAk: e.target.value })} placeholder="AccessKey ID" />
            <input type="password" className="input h-9" value={sms.aliSk} onChange={(e) => setSms({ ...sms, aliSk: e.target.value })} placeholder="AccessKey Secret" />
            <input className="input h-9" value={sms.aliSign} onChange={(e) => setSms({ ...sms, aliSign: e.target.value })} placeholder="短信签名" />
            <input className="input h-9" value={sms.aliTpl} onChange={(e) => setSms({ ...sms, aliTpl: e.target.value })} placeholder="模板代码（如 SMS_123456）" />
          </div>
        )}
        {sms.driver === 'tencent' && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <input className="input h-9" value={sms.txSid} onChange={(e) => setSms({ ...sms, txSid: e.target.value })} placeholder="SecretId" />
            <input type="password" className="input h-9" value={sms.txKey} onChange={(e) => setSms({ ...sms, txKey: e.target.value })} placeholder="SecretKey" />
            <input className="input h-9" value={sms.txAppId} onChange={(e) => setSms({ ...sms, txAppId: e.target.value })} placeholder="SDKAppID" />
            <input className="input h-9" value={sms.txSign} onChange={(e) => setSms({ ...sms, txSign: e.target.value })} placeholder="短信签名" />
            <input className="input h-9" value={sms.txTpl} onChange={(e) => setSms({ ...sms, txTpl: e.target.value })} placeholder="模板 ID" />
          </div>
        )}
        <button onClick={() => void saveOAuth()} disabled={savingOauth} className="btn-primary mt-3 h-9 px-4 text-[12.5px]">
          保存短信配置
        </button>
      </section>

      <section className="card p-5">
        <h2 className="text-[14px] font-medium">内容安全（AI 鉴黄）</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          接入云内容安全，上传时自动审核图片：正常放行、可疑转人工待审、违规直接拒绝。
          演示模式按文件名模拟（含 block / review 关键词触发），用于体验完整流程。
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {(
            [
              { v: 'none', t: '关闭' },
              { v: 'aliyun', t: '阿里云内容安全' },
              { v: 'tencent', t: '腾讯云天御' },
              { v: 'baidu', t: '百度内容审核' },
              { v: 'moderatecontent', t: 'ModerateContent' },
              { v: 'nsfw', t: '本地 NSFW 检测' },
              { v: 'ai', t: 'AI 大模型审核' },
              { v: 'demo', t: '演示模式' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.v}
              onClick={() => setMod({ ...mod, driver: opt.v })}
              className={`rounded-xl border px-3 py-2.5 text-left transition ${
                mod.driver === opt.v
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-[#fbfaf7] text-ink hover:border-[#d6d3c9]'
              }`}
            >
              <div className="text-[12.5px] font-medium">{opt.t}</div>
            </button>
          ))}
        </div>

        {mod.driver !== 'none' && (
          <>
            <div className="mt-4">
              <div className="text-[12px] font-medium">审核时机</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {(
                  [
                    { v: 'async', t: '异步审核', d: '先放行，命中后再下架；上传最快' },
                    { v: 'sync', t: '同步拒绝违规', d: '命中违规直接 HTTP 拒绝，不落文件' },
                    { v: 'strict', t: '严格模式', d: '违规与疑似均直接拒绝' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.v}
                    onClick={() => setMod({ ...mod, mode: opt.v })}
                    className={`rounded-xl border px-3 py-2.5 text-left transition ${
                      mod.mode === opt.v
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-[#fbfaf7] text-ink hover:border-[#d6d3c9]'
                    }`}
                  >
                    <div className="text-[12.5px] font-medium">{opt.t}</div>
                    <div className="mt-0.5 text-[11px] opacity-70">{opt.d}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 rounded-xl border border-line bg-[#fbfaf7] px-3 py-2 text-[12px]">
                转人工阈值
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={mod.reviewScore}
                  onChange={(e) => setMod({ ...mod, reviewScore: Number(e.target.value) || 60 })}
                  className="input h-7 w-16 text-center"
                />
                <span className="text-muted">/100</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-line bg-[#fbfaf7] px-3 py-2 text-[12px]">
                拒绝阈值
                <input
                  type="number"
                  min={2}
                  max={100}
                  value={mod.blockScore}
                  onChange={(e) => setMod({ ...mod, blockScore: Number(e.target.value) || 85 })}
                  className="input h-7 w-16 text-center"
                />
                <span className="text-muted">/100</span>
              </label>
            </div>

            {mod.driver === 'aliyun' && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input
                  className="input h-9"
                  value={mod.aliKey}
                  onChange={(e) => setMod({ ...mod, aliKey: e.target.value })}
                  placeholder="AccessKey ID"
                />
                <input
                  type="password"
                  className="input h-9"
                  value={mod.aliSecret}
                  onChange={(e) => setMod({ ...mod, aliSecret: e.target.value })}
                  placeholder={modSecretSet.ali ? 'Secret 已设置（输入可修改）' : 'AccessKey Secret'}
                />
                <select
                  className="input h-9"
                  value={mod.aliRegion}
                  onChange={(e) => setMod({ ...mod, aliRegion: e.target.value })}
                >
                  {['cn-shanghai', 'cn-beijing', 'cn-hangzhou', 'cn-shenzhen', 'ap-southeast-1'].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mod.driver === 'tencent' && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input
                  className="input h-9"
                  value={mod.txId}
                  onChange={(e) => setMod({ ...mod, txId: e.target.value })}
                  placeholder="SecretId"
                />
                <input
                  type="password"
                  className="input h-9"
                  value={mod.txKey}
                  onChange={(e) => setMod({ ...mod, txKey: e.target.value })}
                  placeholder={modSecretSet.tx ? 'Key 已设置（输入可修改）' : 'SecretKey'}
                />
              </div>
            )}

            {mod.driver === 'baidu' && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input className="input h-9" value={mod.baiduKey} onChange={(e) => setMod({ ...mod, baiduKey: e.target.value })} placeholder="API Key" />
                <input type="password" className="input h-9" value={mod.baiduSecret} onChange={(e) => setMod({ ...mod, baiduSecret: e.target.value })} placeholder={modSecretSet.baidu ? 'Secret 已设置（输入可修改）' : 'Secret Key'} />
              </div>
            )}

            {mod.driver === 'moderatecontent' && (
              <div className="mt-3">
                <input type="password" className="input h-9" value={mod.mcKey} onChange={(e) => setMod({ ...mod, mcKey: e.target.value })} placeholder={modSecretSet.mc ? 'API Key 已设置（输入可修改）' : 'ModerateContent API Key'} />
              </div>
            )}

            {mod.driver === 'ai' && (
              <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
                AI 大模型审核复用「系统设置 → AI 服务」中配置的服务商与密钥，按上方阈值判断
                （默认违规 80 / 疑似 50），疑似违规自动转人工审核。
              </p>
            )}

            {mod.driver === 'nsfw' && (
              <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
                本地启发式检测：按肤色像素占比估算风险，零依赖、不调用外部 API，结果仅供演示参考。
              </p>
            )}
          </>
        )}

        <button onClick={() => void saveOAuth()} disabled={savingOauth} className="btn-primary mt-3 h-9 px-4 text-[12.5px]">
          {savingOauth ? '保存中…' : '保存内容安全配置'}
        </button>
      </section>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
          <div>
            <h2 className="text-[14px] font-medium">注册邀请码</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">配合「系统设置 → 注册策略」开启邀请制后，用户须凭码注册，一码一用。</p>
          </div>
          <button
            onClick={() => void genInvites()}
            disabled={genBusy}
            className="btn-primary h-8 px-3 text-[12px]"
          >
            {genBusy ? '生成中…' : '生成 5 个'}
          </button>
        </div>

        {lastGen.length > 0 && (
          <div className="mx-5 mt-3 rounded-xl border border-accent/30 bg-accent-soft p-3">
            <div className="text-[11px] text-accent">刚生成的邀请码（点击复制）</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {lastGen.map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    void navigator.clipboard.writeText(c);
                    toast(`已复制 ${c}`);
                  }}
                  className="rounded-lg bg-white px-2 py-1 font-mono text-[11.5px] hover:opacity-70"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="divide-y divide-line-soft">
          {invites.length === 0 ? (
            <div className="px-5 py-8 text-center text-[12.5px] text-muted">还没有邀请码</div>
          ) : (
            invites.map((iv) => (
              <div key={iv.id} className="flex items-center justify-between px-5 py-2.5">
                <div>
                  <span className="font-mono text-[12.5px]">{iv.code}</span>
                  {iv.used_by ? (
                    <span className="ml-2 rounded bg-[#ebe9e3] px-1.5 py-0.5 text-[10px] text-muted">已使用</span>
                  ) : !iv.enabled ? (
                    <span className="ml-2 rounded bg-[#ebe9e3] px-1.5 py-0.5 text-[10px] text-muted">已停用</span>
                  ) : iv.expires_at && iv.expires_at < Date.now() ? (
                    <span className="ml-2 rounded bg-[#fdf2f2] px-1.5 py-0.5 text-[10px] text-[#a33]">已过期</span>
                  ) : (
                    <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] text-accent">可用</span>
                  )}
                </div>
                <button
                  onClick={() => void removeInvite(iv.id)}
                  className="rounded-lg px-2 py-1 text-[11.5px] text-danger hover:bg-danger-soft"
                >
                  删除
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <AggLoginPanel />
    </div>
  );
}

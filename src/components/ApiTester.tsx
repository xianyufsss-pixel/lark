'use client';

import { useState } from 'react';

type Endpoint = { method: string; path: string; desc: string; needAuth: boolean };

const ENDPOINTS: Endpoint[] = [
  { method: 'GET', path: '/api/v2/profile', desc: '当前用户信息', needAuth: true },
  { method: 'GET', path: '/api/v2/images', desc: '图片列表', needAuth: true },
  { method: 'GET', path: '/api/v2/storages', desc: '可用存储策略', needAuth: true },
  { method: 'GET', path: '/api/v2/albums', desc: '相册列表', needAuth: true },
  { method: 'GET', path: '/api/v2/explore', desc: '图片广场', needAuth: false },
  { method: 'GET', path: '/api/v2/billing/plans', desc: '套餐列表', needAuth: false },
  { method: 'GET', path: '/api/v2/admin/stats', desc: '后台统计', needAuth: true },
];

export function ApiTester() {
  const [selected, setSelected] = useState(0);
  const [token, setToken] = useState('');
  const [params, setParams] = useState('');
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(false);

  async function run() {
    const ep = ENDPOINTS[selected];
    setLoading(true);
    setResult('');
    try {
      const url = `${ep.path}${params.startsWith('?') || params.startsWith('&') ? params : params ? `?${params}` : ''}`;
      const res = await fetch(url, {
        method: ep.method,
        headers: ep.needAuth && token ? { Authorization: `Bearer ${token}` } : {},
      });
      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch { /* 原样显示 */ }
      setResult(`HTTP ${res.status}\n${pretty}`);
    } catch (err) {
      setResult(`请求失败：${err instanceof Error ? err.message : '未知错误'}`);
    } finally {
      setLoading(false);
    }
  }

  const ep = ENDPOINTS[selected];

  return (
    <section className="card mt-8 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">在线调试</h2>
          <p className="mt-1 text-[11.5px] text-muted">直接在浏览器里试调用接口，令牌从「设置 → API 令牌」创建。</p>
        </div>
        <a href="/api/openapi.json" target="_blank" className="btn-outline h-8 px-3 text-[11.5px]">
          查看 OpenAPI 3.0 规范 ↗
        </a>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr]">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-muted">接口</span>
          <select
            value={selected}
            onChange={(e) => {
              setSelected(Number(e.target.value));
              setResult('');
            }}
            className="input h-9"
          >
            {ENDPOINTS.map((e, i) => (
              <option key={e.path} value={i}>
                {e.method} {e.path} — {e.desc}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-muted">Bearer 令牌{ep.needAuth ? '（必填）' : '（可选）'}</span>
          <input value={token} onChange={(e) => setToken(e.target.value)} className="input h-9" placeholder="1|xxxxxxxx" />
        </label>
      </div>

      <label className="mt-3 flex flex-col gap-1">
        <span className="text-[11px] text-muted">查询参数（如 page=1&per_page=10）</span>
        <input value={params} onChange={(e) => setParams(e.target.value)} className="input h-9" placeholder="page=1&per_page=10" />
      </label>

      <div className="mt-4 flex items-center gap-3">
        <button onClick={() => void run()} disabled={loading} className="btn-primary h-9 px-4 text-[12.5px]">
          {loading ? '请求中…' : '发送请求'}
        </button>
        <code className="text-[11.5px] text-muted">{ep.method} {ep.path}</code>
      </div>

      {result && (
        <pre className="mt-4 max-h-[320px] overflow-auto rounded-xl border border-line bg-[#1a1a1f] p-4 text-[11.5px] leading-relaxed text-[#e6e4de]">
          {result}
        </pre>
      )}
    </section>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/lib/toast';

type SubscriptionData = {
  current: {
    plan_id: number;
    plan_name: string;
    bonus_capacity: number;
    expires_at: number | null;
    expired: boolean;
  } | null;
  orders: {
    id: number;
    order_no: string;
    plan_name: string;
    amount: number;
    status: string;
    coupon_code: string;
    paid_at: number | null;
    created_at: number;
  }[];
};

const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  paid: { text: '已支付', cls: 'bg-accent-soft text-accent' },
  pending: { text: '待支付', cls: 'bg-[#fdf6e3] text-[#9a6b1f]' },
  cancelled: { text: '已关闭', cls: 'bg-[#f0eee9] text-muted' },
};

function fmtMoney(fen: number) {
  return `¥${(fen / 100).toFixed(2).replace(/\.00$/, '')}`;
}

function fmtDate(ts: number | null) {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function fmtBytes(b: number) {
  if (!b) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = b;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

export function SubscriptionPanel() {
  const [data, setData] = useState<SubscriptionData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/v2/billing/subscription', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') setData(json.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <section className="card p-5">
        <div className="skeleton h-24 rounded-xl" />
      </section>
    );
  }

  const cur = data?.current;

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
        <div>
          <h2 className="text-[14px] font-medium">我的订阅</h2>
          <p className="mt-0.5 text-[11.5px] text-muted">套餐状态、容量加量与订单记录</p>
        </div>
        <a href="/pricing" className="btn-outline h-8 px-3 text-[12px]">
          {cur && !cur.expired ? '续费/升级' : '去购买套餐'}
        </a>
      </div>

      <div className="px-5 py-4">
        {cur ? (
          <div
            className={`rounded-xl border p-4 ${cur.expired ? 'border-line bg-[#f7f6f2]' : 'border-accent/40 bg-accent-soft/50'}`}
          >
            <div className="flex items-center justify-between">
              <div className="text-[13.5px] font-semibold">{cur.plan_name}</div>
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  cur.expired ? 'bg-[#ebe9e3] text-muted' : 'bg-accent text-white'
                }`}
              >
                {cur.expired ? '已过期' : '生效中'}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
              <span>
                容量加量：<b className="text-ink">+{fmtBytes(cur.bonus_capacity)}</b>
              </span>
              <span>
                到期时间：<b className="text-ink">{cur.expires_at ? fmtDate(cur.expires_at) : '永久有效'}</b>
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[12.5px] text-muted">
            还没有订阅套餐。购买后可获容量加量与专属角色组权益。
          </div>
        )}
      </div>

      {data && data.orders.length > 0 && (
        <div className="border-t border-line-soft">
          <div className="px-5 pt-3 text-[11.5px] text-muted">订单记录</div>
          <div className="divide-y divide-line-soft px-5 pb-2">
            {data.orders.map((o) => {
              const st = STATUS_LABEL[o.status] ?? STATUS_LABEL.cancelled;
              return (
                <div key={o.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="text-[12.5px] font-medium">
                      {o.plan_name}
                      {o.coupon_code && (
                        <span className="ml-2 rounded bg-[#f2f0ea] px-1.5 py-0.5 text-[10px] text-muted">
                          券 {o.coupon_code}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {o.order_no} · {fmtDate(o.created_at)}
                      {o.status === 'pending' && ' · 30 分钟内未支付将自动关闭'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[12.5px] font-semibold">{fmtMoney(o.amount)}</div>
                    <span className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] ${st.cls}`}>
                      {st.text}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

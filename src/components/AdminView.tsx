'use client';

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatBytes, formatDate } from '@/lib/utils';

type UserRow = {
  id: number;
  email: string;
  name: string;
  is_admin: boolean;
  status: string;
  capacity_used: number;
  image_count: number;
  created_at: number;
  role_group_id: number;
  role_group_name: string | null;
};

type Group = {
  id: number;
  name: string;
  max_capacity: number;
  max_file_size: number;
  rate_per_min: number;
  allowed_ext: string;
};

export function AdminView() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/v2/admin/users', { cache: 'no-store' });
      const json = await res.json();
      if (json.status === 'success') {
        setUsers(json.data.data);
        setGroups(json.data.role_groups);
      } else {
        toast(json.message || '加载失败', 'error');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function update(id: number, patch: Record<string, unknown>) {
    const res = await fetch('/api/v2/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...patch }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '操作失败', 'error');
    toast('已更新');
    await load();
  }

  return (
    <div className="mx-auto max-w-[1000px] px-5 py-6 lg:px-10 lg:py-9">
      <h1 className="text-[24px] font-semibold tracking-tight">管理</h1>
      <p className="mt-1 text-[13px] text-muted">用户、角色组与额度。角色组决定了每个人的容量、单文件上限与上传频率。</p>

      <section className="card mt-7 overflow-hidden">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
          <h2 className="text-[14px] font-medium">用户</h2>
          <span className="text-[11.5px] text-muted">共 {users.length} 人</span>
        </div>

        {loading ? (
          <div className="space-y-2 p-5">
            <div className="skeleton h-12 rounded-lg" />
            <div className="skeleton h-12 rounded-lg" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-line-soft text-[11px] text-muted">
                  <th className="px-5 py-2.5 font-medium">用户</th>
                  <th className="px-3 py-2.5 font-medium">角色组</th>
                  <th className="px-3 py-2.5 font-medium">图片</th>
                  <th className="px-3 py-2.5 font-medium">用量</th>
                  <th className="px-3 py-2.5 font-medium">注册时间</th>
                  <th className="px-5 py-2.5 font-medium">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {users.map((u) => (
                  <tr key={u.id} className="transition hover:bg-black/[0.015]">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-ink text-[10.5px] font-semibold text-white">
                          {u.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 font-medium">
                            {u.name}
                            {u.is_admin && (
                              <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9.5px] font-medium text-accent">
                                管理员
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-muted">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <select
                        value={u.role_group_id}
                        onChange={(e) => void update(u.id, { role_group_id: Number(e.target.value) })}
                        className="rounded-lg border border-line bg-surface px-2 py-1 text-[11.5px] outline-none focus:border-accent/60"
                      >
                        {groups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-3 tabular-nums text-ink-soft">{u.image_count}</td>
                    <td className="px-3 py-3 tabular-nums text-ink-soft">{formatBytes(u.capacity_used)}</td>
                    <td className="px-3 py-3 text-[11.5px] text-muted">{formatDate(u.created_at)}</td>
                    <td className="px-5 py-3">
                      <button
                        onClick={() => void update(u.id, { status: u.status === 'active' ? 'disabled' : 'active' })}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10.5px] font-medium transition ${
                          u.status === 'active'
                            ? 'bg-[#eaf6ef] text-[#2b7a54] hover:bg-[#ddf0e5]'
                            : 'bg-[#f3f1ec] text-muted hover:bg-[#eae7df]'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${u.status === 'active' ? 'bg-[#2b7a54]' : 'bg-muted'}`} />
                        {u.status === 'active' ? '正常' : '已停用'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.id} className="card p-4">
            <div className="text-[13px] font-medium">{g.name}</div>
            <div className="mt-2 space-y-1 text-[11.5px] text-muted">
              <div>容量上限：{g.max_capacity ? formatBytes(g.max_capacity) : '不限'}</div>
              <div>单文件：{g.max_file_size ? formatBytes(g.max_file_size) : '不限'}</div>
              <div>速率：{g.rate_per_min ? `${g.rate_per_min} 次 / 分钟` : '不限'}</div>
              <div className="truncate">格式：{g.allowed_ext}</div>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

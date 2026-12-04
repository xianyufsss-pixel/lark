'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatBytes, formatDate } from '@/lib/utils';
import { Section, Modal, Field, EmptyHint } from './ui';

type UserRow = {
  id: number;
  email: string;
  name: string;
  is_admin: boolean;
  is_guest: boolean;
  status: string;
  capacity_used: number;
  image_count: number;
  last_login_at: number | null;
  created_at: number;
  role_group_id: number;
  role_group_name: string | null;
};

type Group = { id: number; name: string; max_capacity: number };

export function UsersPanel({ currentUserId }: { currentUserId: number }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [pwdTarget, setPwdTarget] = useState<UserRow | null>(null);
  const [newPwd, setNewPwd] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch('/api/v2/admin/users', { cache: 'no-store' });
    const json = await res.json();
    if (json.status === 'success') {
      setUsers(json.data.data);
      setGroups(json.data.role_groups);
    } else {
      toast(json.message || '加载失败', 'error');
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function patch(id: number, body: Record<string, unknown>, silent = false) {
    const res = await fetch('/api/v2/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...body }),
    });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '操作失败', 'error');
    if (!silent) toast('已更新');
    await load();
    return true;
  }

  async function remove(user: UserRow) {
    if (!confirm(`删除用户「${user.name}」？该操作不可撤销。`)) return;
    const res = await fetch(`/api/v2/admin/users?id=${user.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '删除失败', 'error');
    toast('已删除');
    await load();
  }

  async function savePassword() {
    if (!pwdTarget) return;
    if (newPwd.length < 6) return toast('密码至少 6 位', 'error');
    setBusy(true);
    try {
      const ok = await patch(pwdTarget.id, { password: newPwd }, true);
      if (ok) {
        toast('密码已重置');
        setPwdTarget(null);
        setNewPwd('');
      }
    } finally {
      setBusy(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [users, query]);

  return (
    <Section
      title="用户"
      description="调整角色组即可改变容量与上传限制；停用账号会立刻使其登录态与令牌失效。"
      action={
        <div className="relative shrink-0">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索昵称或邮箱"
            className="w-[180px] rounded-lg border border-line bg-surface px-3 py-1.5 text-[12px] outline-none focus:border-accent/60"
          />
        </div>
      }
    >
      {loading ? (
        <div className="space-y-2">
          <div className="skeleton h-12 rounded-lg" />
          <div className="skeleton h-12 rounded-lg" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyHint>没有匹配的用户。</EmptyHint>
      ) : (
        <div className="-mx-5 -mb-5 overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-line-soft text-[11px] text-muted">
                <th className="px-5 py-2.5 font-medium">用户</th>
                <th className="px-3 py-2.5 font-medium">角色组</th>
                <th className="px-3 py-2.5 font-medium">图片</th>
                <th className="px-3 py-2.5 font-medium">用量</th>
                <th className="px-3 py-2.5 font-medium">最后登录</th>
                <th className="px-3 py-2.5 font-medium">状态</th>
                <th className="px-5 py-2.5 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {filtered.map((u) => (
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
                          {u.is_guest && (
                            <span className="rounded bg-[#f3f1ec] px-1.5 py-0.5 text-[9.5px] text-muted">
                              游客上传
                            </span>
                          )}
                          {u.id === currentUserId && (
                            <span className="rounded bg-[#f3f1ec] px-1.5 py-0.5 text-[9.5px] text-muted">你</span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-muted">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <select
                      value={u.role_group_id}
                      onChange={(e) => void patch(u.id, { role_group_id: Number(e.target.value) })}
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
                  <td className="px-3 py-3 text-[11px] text-muted">{formatDate(u.last_login_at)}</td>
                  <td className="px-3 py-3">
                    <button
                      disabled={u.is_guest}
                      onClick={() => void patch(u.id, { status: u.status === 'active' ? 'disabled' : 'active' })}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10.5px] font-medium transition ${
                        u.status === 'active'
                          ? 'bg-[#eaf6ef] text-[#2b7a54] hover:bg-[#ddf0e5]'
                          : 'bg-[#f3f1ec] text-muted hover:bg-[#eae7df]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${u.status === 'active' ? 'bg-[#2b7a54]' : 'bg-muted'}`}
                      />
                      {u.status === 'active' ? '正常' : '已停用'}
                    </button>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {u.is_guest ? (
                        <a
                          href="/dashboard?owner=guest"
                          className="rounded-md px-2 py-1 text-[11px] text-ink-soft transition hover:bg-black/5"
                        >
                          查看图片
                        </a>
                      ) : (
                      <button
                        onClick={() => {
                          setPwdTarget(u);
                          setNewPwd('');
                        }}
                        className="rounded-md px-2 py-1 text-[11px] text-ink-soft transition hover:bg-black/5"
                      >
                        重置密码
                      </button>
                      )}
                      {u.id !== currentUserId && !u.is_guest && (
                        <button
                          onClick={() => void patch(u.id, { is_admin: !u.is_admin })}
                          className="rounded-md px-2 py-1 text-[11px] text-ink-soft transition hover:bg-black/5"
                        >
                          {u.is_admin ? '取消管理员' : '设为管理员'}
                        </button>
                      )}
                      {u.id !== currentUserId && !u.is_guest && u.image_count === 0 && (
                        <button
                          onClick={() => void remove(u)}
                          className="rounded-md px-2 py-1 text-[11px] text-danger transition hover:bg-danger/5"
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={!!pwdTarget}
        title={`重置 ${pwdTarget?.name ?? ''} 的密码`}
        onClose={() => setPwdTarget(null)}
        onConfirm={savePassword}
        busy={busy}
        confirmText="确认重置"
      >
        <Field label="新密码" hint="至少 6 位。重置后该用户已有的登录态仍然有效。">
          <input
            value={newPwd}
            onChange={(e) => setNewPwd(e.target.value)}
            type="text"
            className="input font-mono"
            placeholder="输入新密码"
          />
        </Field>
      </Modal>
    </Section>
  );
}

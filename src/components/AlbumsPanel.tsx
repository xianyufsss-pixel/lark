'use client';

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { Section, EmptyHint, Field, Modal, Toggle } from './admin/ui';

type Row = {
  id: number;
  name: string;
  is_public: boolean;
  has_password: boolean;
  cover_image_id: number | null;
  cover_path: string | null;
  image_count: number;
};

export function AlbumsPanel() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Row | null>(null);
  const [name, setName] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [password, setPassword] = useState('');
  const [clearPassword, setClearPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch('/api/v2/albums', { cache: 'no-store' }).then((r) => r.json());
    if (res.status === 'success') setRows(res.data.data ?? res.data);
    else toast(res.message || '加载相册失败', 'error');
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  function openEdit(row: Row) {
    setEditing(row);
    setName(row.name);
    setIsPublic(row.is_public);
    setPassword('');
    setClearPassword(false);
  }

  async function save() {
    if (!editing) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { name, is_public: isPublic };
      if (clearPassword) payload.password = '';
      else if (password.trim()) payload.password = password.trim();

      const res = await fetch(`/api/v2/albums/${editing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then((r) => r.json());

      if (res.status !== 'success') {
        toast(res.message || '保存失败', 'error');
        return;
      }
      toast('相册设置已保存');
      setEditing(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(row: Row) {
    const url = `${window.location.origin}/a/${row.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(row.is_public ? '公开链接已复制' : '链接已复制，但相册未公开，需先开启公开访问');
    } catch {
      toast('复制失败', 'error');
    }
  }

  return (
    <Section
      title="相册"
      description="公开相册会生成独立访问页，可设置访问密码；未公开的相册只有你自己能看到。"
    >
      {loading ? (
        <p className="py-10 text-center text-[12px] text-muted">加载中…</p>
      ) : rows.length === 0 ? (
        <EmptyHint>还没有相册。图片库左侧可以新建相册，用来归类不同项目的图片。</EmptyHint>
      ) : (
        <div className="divide-y divide-line-soft">
          {rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center gap-3 py-3">
              {row.cover_path ? (
                <img
                  src={`/i/${row.cover_path}?p=thumb`}
                  alt={row.name}
                  className="h-12 w-12 shrink-0 rounded-lg border border-line object-cover"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-line text-[10px] text-muted">
                  无图
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-medium">{row.name}</span>
                  {row.is_public ? (
                    <span className="chip border-accent/25 bg-accent-soft text-accent">公开</span>
                  ) : (
                    <span className="chip text-muted">私有</span>
                  )}
                  {row.has_password && <span className="chip">密码</span>}
                </div>
                <p className="mt-0.5 text-[11px] text-muted">{row.image_count} 张图片</p>
              </div>

              <div className="flex items-center gap-1.5">
                <button onClick={() => void copyLink(row)} className="btn-ghost px-2.5 py-1.5 text-[12px]">
                  复制链接
                </button>
                {row.image_count > 0 && (
                  <a
                    href={`/api/v2/download?album_id=${row.id}`}
                    className="btn-ghost px-2.5 py-1.5 text-[12px]"
                  >
                    下载
                  </a>
                )}
                {row.is_public && (
                  <a
                    href={`/a/${row.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ghost px-2.5 py-1.5 text-[12px]"
                  >
                    预览
                  </a>
                )}
                <button onClick={() => openEdit(row)} className="btn-outline px-2.5 py-1.5 text-[12px]">
                  设置
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={!!editing}
        title="相册设置"
        onClose={() => setEditing(null)}
        onConfirm={() => void save()}
        busy={busy}
      >
        <div className="space-y-3">
          <Field label="相册名称">
            <input value={name} onChange={(e) => setName(e.target.value)} className="input" />
          </Field>

          <Toggle
            checked={isPublic}
            onChange={setIsPublic}
            label="公开访问"
            description="开启后，任何人可通过 /a/{id} 打开这个相册"
          />

          <Field
            label="访问密码"
            hint={editing?.has_password ? '已设置密码，留空表示不修改' : '至少 4 位，留空表示不设密码'}
          >
            <input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editing?.has_password ? '••••••' : '不设置则无需密码'}
              className="input"
              autoComplete="new-password"
            />
          </Field>

          {editing?.has_password && (
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-soft">
              <input
                type="checkbox"
                checked={clearPassword}
                onChange={(e) => setClearPassword(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#5b54ff]"
              />
              清除已有密码
            </label>
          )}
        </div>
      </Modal>
    </Section>
  );
}

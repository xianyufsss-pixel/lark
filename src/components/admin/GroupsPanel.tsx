'use client';

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast';
import { formatBytes } from '@/lib/utils';
import { Field, Modal, Section, Toggle, EmptyHint } from './ui';

type Group = {
  id: number;
  name: string;
  is_default: boolean;
  max_capacity: number;
  max_file_size: number;
  allowed_ext: string;
  rate_per_min: number;
  rate_per_hour: number;
  rate_per_day: number;
  max_concurrent: number;
  min_width: number;
  max_width: number;
  min_height: number;
  max_height: number;
  allow_guest: boolean;
  retention_days: number;
  compress_quality: number;
  max_edge: number;
  convert_webp: boolean;
  strip_exif: boolean;
  need_review: boolean;
  bind_domain: string;
  permissions: { allow_public: boolean; allow_album_password: boolean; allow_original_download: boolean };
  user_count: number;
  storage_ids: number[];
};

type StorageBrief = { id: number; name: string; driver: string; enabled: boolean };

const MB = 1024 * 1024;

const BLANK: Group = {
  id: 0,
  name: '',
  is_default: false,
  max_capacity: 2 * 1024 * MB,
  max_file_size: 10 * MB,
  allowed_ext: 'jpg,jpeg,png,gif,webp,avif',
  rate_per_min: 60,
  rate_per_hour: 0,
  rate_per_day: 0,
  max_concurrent: 0,
  min_width: 0,
  max_width: 0,
  min_height: 0,
  max_height: 0,
  allow_guest: false,
  retention_days: 0,
  compress_quality: 0,
  max_edge: 0,
  convert_webp: false,
  strip_exif: false,
  need_review: false,
  bind_domain: '',
  permissions: { allow_public: true, allow_album_password: true, allow_original_download: true },
  user_count: 0,
  storage_ids: [],
};

export function GroupsPanel() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [storages, setStorages] = useState<StorageBrief[]>([]);
  const [editing, setEditing] = useState<Group | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    const [gRes, sRes] = await Promise.all([
      fetch('/api/v2/admin/groups', { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/v2/admin/storages', { cache: 'no-store' }).then((r) => r.json()),
    ]);
    if (gRes.status === 'success') setGroups(gRes.data);
    else toast(gRes.message || '加载角色组失败', 'error');
    if (sRes.status === 'success') setStorages(sRes.data);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function save() {
    if (!editing) return;
    if (!editing.name.trim()) return toast('请填写名称', 'error');
    setBusy(true);
    try {
      const payload = {
        ...editing,
        id: editing.id || undefined,
        max_capacity: Math.round(editing.max_capacity),
        max_file_size: Math.round(editing.max_file_size),
      };
      const res = await fetch('/api/v2/admin/groups', {
        method: editing.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.status !== 'success') return toast(json.message || '保存失败', 'error');
      toast('已保存');
      setEditing(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function remove(group: Group) {
    if (!confirm(`删除角色组「${group.name}」？`)) return;
    const res = await fetch(`/api/v2/admin/groups?id=${group.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.status !== 'success') return toast(json.message || '删除失败', 'error');
    toast('已删除');
    await load();
  }

  const set = (patch: Partial<Group>) => setEditing((prev) => (prev ? { ...prev, ...patch } : prev));

  return (
    <div className="space-y-4">
      <Section
        title="角色组"
        description="角色组决定容量、单文件上限、上传频率、可用格式与可用存储。新用户注册后归入默认角色组。"
        action={
          <button onClick={() => setEditing({ ...BLANK })} className="btn-primary shrink-0">
            新建角色组
          </button>
        }
      >
        {loading ? (
          <div className="space-y-2">
            <div className="skeleton h-16 rounded-xl" />
            <div className="skeleton h-16 rounded-xl" />
          </div>
        ) : groups.length === 0 ? (
          <EmptyHint>还没有角色组。</EmptyHint>
        ) : (
          <div className="space-y-2.5">
            {groups.map((g) => (
              <div key={g.id} className="rounded-xl border border-line-soft bg-[#fbfaf8] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium">{g.name}</span>
                      {g.is_default && (
                        <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9.5px] font-medium text-accent">
                          默认
                        </span>
                      )}
                      <span className="text-[10.5px] text-muted">{g.user_count} 位用户</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                      <span>容量 {g.max_capacity ? formatBytes(g.max_capacity) : '不限'}</span>
                      <span>单文件 {g.max_file_size ? formatBytes(g.max_file_size) : '不限'}</span>
                      <span>频率 {g.rate_per_min ? `${g.rate_per_min}/分` : '不限'}</span>
                      <span>每小时 {g.rate_per_hour ? `${g.rate_per_hour} 张` : '不限'}</span>
                      <span>每日 {g.rate_per_day ? `${g.rate_per_day} 张` : '不限'}</span>
                      <span>格式 {g.allowed_ext}</span>
                      <span>
                        处理{' '}
                        {[
                          g.compress_quality > 0 ? `质量 ${g.compress_quality}` : '',
                          g.max_edge > 0 ? `长边 ${g.max_edge}` : '',
                          g.convert_webp ? '转 WebP' : '',
                          g.strip_exif ? '清 EXIF' : '',
                        ].filter(Boolean).join(' · ') || '原样存储'}
                      </span>
                      {g.need_review && <span className="text-[#a06a1f]">上传后需审核</span>}
                      <span>
                        存储{' '}
                        {g.storage_ids.length === 0
                          ? '全部'
                          : g.storage_ids
                              .map((id) => storages.find((s) => s.id === id)?.name || `#${id}`)
                              .join('、')}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button onClick={() => setEditing({ ...g })} className="btn-outline px-3 py-1.5 text-[11.5px]">
                      编辑
                    </button>
                    {!g.is_default && (
                      <button
                        onClick={() => void remove(g)}
                        className="btn-ghost px-2.5 py-1.5 text-[11.5px] text-danger hover:bg-danger/5"
                      >
                        删除
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Modal
        open={!!editing}
        title={editing?.id ? '编辑角色组' : '新建角色组'}
        onClose={() => setEditing(null)}
        onConfirm={save}
        busy={busy}
        wide
      >
        {editing && (
          <div className="space-y-4">
            <Field label="名称">
              <input
                value={editing.name}
                onChange={(e) => set({ name: e.target.value })}
                className="input"
                placeholder="例如：访客、团队成员、VIP"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="容量上限" hint="0 表示不限">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={Math.round(editing.max_capacity / MB)}
                    onChange={(e) => set({ max_capacity: Math.max(0, Number(e.target.value) || 0) * MB })}
                    className="input"
                  />
                  <span className="text-[11.5px] text-muted">MB</span>
                </div>
              </Field>
              <Field label="单文件上限" hint="0 表示不限">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={Math.round(editing.max_file_size / MB)}
                    onChange={(e) => set({ max_file_size: Math.max(0, Number(e.target.value) || 0) * MB })}
                    className="input"
                  />
                  <span className="text-[11.5px] text-muted">MB</span>
                </div>
              </Field>
              <Field label="每分钟上传次数" hint="0 表示不限">
                <input
                  type="number"
                  min={0}
                  value={editing.rate_per_min}
                  onChange={(e) => set({ rate_per_min: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
              <Field label="每日上传次数" hint="0 表示不限">
                <input
                  type="number"
                  min={0}
                  value={editing.rate_per_day}
                  onChange={(e) => set({ rate_per_day: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
              <Field label="每小时上传次数" hint="0 表示不限">
                <input
                  type="number"
                  min={0}
                  value={editing.rate_per_hour}
                  onChange={(e) => set({ rate_per_hour: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
              <Field label="同时上传数" hint="0 表示不限；超出会直接拒绝，避免占满内存">
                <input
                  type="number"
                  min={0}
                  value={editing.max_concurrent}
                  onChange={(e) => set({ max_concurrent: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
              <Field label="图片保留天数" hint="0 表示永久；只对之后新上传的图片生效">
                <input
                  type="number"
                  min={0}
                  value={editing.retention_days}
                  onChange={(e) => set({ retention_days: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="最小宽度" hint="px，0 不限">
                <input
                  type="number"
                  min={0}
                  value={editing.min_width}
                  onChange={(e) => set({ min_width: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
              <Field label="最大宽度" hint="px，0 不限">
                <input
                  type="number"
                  min={0}
                  value={editing.max_width}
                  onChange={(e) => set({ max_width: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
              <Field label="最小高度" hint="px，0 不限">
                <input
                  type="number"
                  min={0}
                  value={editing.min_height}
                  onChange={(e) => set({ min_height: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
              <Field label="最大高度" hint="px，0 不限">
                <input
                  type="number"
                  min={0}
                  value={editing.max_height}
                  onChange={(e) => set({ max_height: Math.max(0, Number(e.target.value) || 0) })}
                  className="input"
                />
              </Field>
            </div>

            <Field label="允许的图片格式" hint="逗号分隔，例如 jpg,png,webp,gif,avif">
              <input
                value={editing.allowed_ext}
                onChange={(e) => set({ allowed_ext: e.target.value })}
                className="input font-mono text-[12px]"
              />
            </Field>

            <div className="rounded-xl border border-line-soft bg-[#fbfaf8] p-3.5">
              <div className="mb-1 text-[12px] font-medium">图片处理</div>
              <p className="mb-3 text-[10.5px] leading-relaxed text-muted">
                上传时按策略重编码，一次编码同时完成缩放、压缩与去 EXIF。动图（GIF / 多帧 WebP）会自动跳过，避免丢帧。
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="压缩质量" hint="1–100；0 表示不重编码，原样存储">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={editing.compress_quality}
                      onChange={(e) => set({ compress_quality: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                      className="input"
                    />
                    <span className="text-[11.5px] text-muted">/100</span>
                  </div>
                </Field>
                <Field label="长边上限" hint="超过则等比缩小；0 表示不限">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      value={editing.max_edge}
                      onChange={(e) => set({ max_edge: Math.max(0, Number(e.target.value) || 0) })}
                      className="input"
                    />
                    <span className="text-[11.5px] text-muted">px</span>
                  </div>
                </Field>
              </div>
              <div className="mt-3">
                <Toggle
                  checked={editing.convert_webp}
                  onChange={(v) => set({ convert_webp: v })}
                  label="统一转为 WebP"
                  description="体积通常比 JPG 小 25–35%，所有现代浏览器都支持"
                />
                <Toggle
                  checked={editing.strip_exif}
                  onChange={(v) => set({ strip_exif: v })}
                  label="清除 EXIF 与拍摄信息"
                  description="去掉相机型号、GPS 坐标等；开启压缩后默认已清除"
                />
                <Toggle
                  checked={editing.need_review}
                  onChange={(v) => set({ need_review: v })}
                  label="上传后需管理员审核"
                  description="新图进入待审列表且不公开，管理员通过后才出现在广场与公开页"
                />
              </div>

              <div className="mt-3">
                <span className="mb-1.5 block text-[11.5px] font-medium text-ink-soft">绑定独立域名</span>
                <input
                  className="input h-9 font-mono text-[12px]"
                  value={editing.bind_domain ?? ''}
                  onChange={(e) => set({ bind_domain: e.target.value })}
                  placeholder="img.example.com（链接将使用该域名；需自行解析 CNAME）"
                />
                <p className="mt-1 text-[11px] text-muted">该组用户生成的外链会替换为绑定域名，适合 CDN 加速或品牌展示。</p>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[11.5px] font-medium text-ink-soft">可用存储</span>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {storages.map((s) => {
                  const checked = editing.storage_ids.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-line-soft px-3 py-2 text-[12px]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          set({
                            storage_ids: e.target.checked
                              ? [...editing.storage_ids, s.id]
                              : editing.storage_ids.filter((id) => id !== s.id),
                          })
                        }
                        className="h-3.5 w-3.5 accent-[#5b54ff]"
                      />
                      <span className="truncate">{s.name}</span>
                      <span className="ml-auto text-[10px] text-muted">{s.driver}</span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10.5px] text-muted">不勾选任何存储时，该角色组可使用全部启用的存储。</p>
            </div>

            <div className="border-t border-line-soft pt-2">
              <Toggle
                checked={editing.is_default}
                onChange={(v) => set({ is_default: v })}
                label="设为默认角色组"
                description="新注册用户将自动归入该组"
              />
              <Toggle
                checked={editing.allow_guest}
                onChange={() => undefined}
                disabled
                label="允许游客上传"
                description="暂未启用：需要公开上传页配套，现有上传接口均要求登录"
              />
              <Toggle
                checked={editing.permissions.allow_public}
                onChange={(v) => set({ permissions: { ...editing.permissions, allow_public: v } })}
                label="允许上传公开图片"
                description="关闭后，该组用户上传的图片一律为私有，只能自己访问"
              />
              <Toggle
                checked={editing.permissions.allow_album_password}
                onChange={(v) => set({ permissions: { ...editing.permissions, allow_album_password: v } })}
                label="允许设置相册密码"
                description="关闭后，该组用户不能给公开相册加访问密码"
              />
              <Toggle
                checked={editing.permissions.allow_original_download}
                onChange={(v) => set({ permissions: { ...editing.permissions, allow_original_download: v } })}
                label="允许下载原图"
                description="关闭后，该组用户不能打包下载原图，只能查看"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

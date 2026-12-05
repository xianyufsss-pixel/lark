import { NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { roleGroups, storageRoleGroup, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { groupPermissions } from '@/lib/roles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可访问', 403);

  const groups = await db.select().from(roleGroups).orderBy(roleGroups.id);
  const links = await db.select().from(storageRoleGroup);
  const counts = await db
    .select({ roleGroupId: users.roleGroupId, c: sql<number>`count(*)` })
    .from(users)
    .groupBy(users.roleGroupId);

  const countMap = new Map(counts.map((c) => [c.roleGroupId, Number(c.c)]));

  return apiOk(
    groups.map((g) => ({
      id: g.id,
      name: g.name,
      is_default: !!g.isDefault,
      max_capacity: g.maxCapacity,
      max_file_size: g.maxFileSize,
      allowed_ext: g.allowedExt,
      rate_per_min: g.ratePerMin,
      rate_per_hour: g.ratePerHour,
      rate_per_day: g.ratePerDay,
      max_concurrent: g.maxConcurrent,
      min_width: g.minWidth,
      max_width: g.maxWidth,
      min_height: g.minHeight,
      max_height: g.maxHeight,
      allow_guest: !!g.allowGuest,
      retention_days: g.retentionDays,
      compress_quality: g.compressQuality,
      max_edge: g.maxEdge,
      convert_webp: !!g.convertWebp,
      strip_exif: !!g.stripExif,
      need_review: !!g.needReview,
      bind_domain: g.bindDomain || '',
      permissions: groupPermissions(g),
      user_count: countMap.get(g.id) ?? 0,
      storage_ids: links.filter((l) => l.roleGroupId === g.id).map((l) => l.storageId),
    })),
  );
}

type GroupBody = {
  name?: string;
  max_capacity?: number;
  max_file_size?: number;
  allowed_ext?: string;
  rate_per_min?: number;
  rate_per_hour?: number;
  rate_per_day?: number;
  max_concurrent?: number;
  min_width?: number;
  max_width?: number;
  min_height?: number;
  max_height?: number;
  allow_guest?: boolean;
  retention_days?: number;
  compress_quality?: number;
  max_edge?: number;
  convert_webp?: boolean;
  strip_exif?: boolean;
  need_review?: boolean;
  bind_domain?: string;
  permissions?: { allow_public?: boolean; allow_album_password?: boolean; allow_original_download?: boolean };
  is_default?: boolean;
  storage_ids?: number[];
};

function serializePermissions(input: GroupBody['permissions']) {
  const base = { allow_public: true, allow_album_password: true, allow_original_download: true };
  if (!input) return JSON.stringify(base);
  return JSON.stringify({
    allow_public: input.allow_public !== false,
    allow_album_password: input.allow_album_password !== false,
    allow_original_download: input.allow_original_download !== false,
  });
}

async function replaceStorageLinks(groupId: number, storageIds: number[]) {
  await db.delete(storageRoleGroup).where(eq(storageRoleGroup.roleGroupId, groupId));
  const unique = [...new Set(storageIds.filter((id) => Number.isFinite(id) && id > 0))];
  for (const storageId of unique) {
    await db.insert(storageRoleGroup).values({ storageId, roleGroupId: groupId }).run();
  }
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const body = (await req.json().catch(() => ({}))) as GroupBody;
  const name = (body.name || '').trim();
  if (!name) return apiError('角色组名称不能为空', 422);

  const [row] = await db
    .insert(roleGroups)
    .values({
      name,
      isDefault: 0,
      maxCapacity: Math.max(0, Number(body.max_capacity) || 0),
      maxFileSize: Math.max(0, Number(body.max_file_size) || 0),
      allowedExt: (body.allowed_ext || 'jpg,jpeg,png,gif,webp,avif').trim(),
      ratePerMin: Math.max(0, Number(body.rate_per_min) || 0),
      ratePerHour: Math.max(0, Number(body.rate_per_hour) || 0),
      ratePerDay: Math.max(0, Number(body.rate_per_day) || 0),
      maxConcurrent: Math.max(0, Number(body.max_concurrent) || 0),
      minWidth: Math.max(0, Number(body.min_width) || 0),
      maxWidth: Math.max(0, Number(body.max_width) || 0),
      minHeight: Math.max(0, Number(body.min_height) || 0),
      maxHeight: Math.max(0, Number(body.max_height) || 0),
      allowGuest: body.allow_guest ? 1 : 0,
      retentionDays: Math.max(0, Number(body.retention_days) || 0),
      compressQuality: Math.min(100, Math.max(0, Number(body.compress_quality) || 0)),
      maxEdge: Math.max(0, Number(body.max_edge) || 0),
      convertWebp: body.convert_webp ? 1 : 0,
      stripExif: body.strip_exif ? 1 : 0,
      needReview: body.need_review ? 1 : 0,
      bindDomain: String(body.bind_domain ?? '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '').slice(0, 120),
      permissions: serializePermissions(body.permissions),
      createdAt: Date.now(),
    })
    .returning();

  if (Array.isArray(body.storage_ids)) await replaceStorageLinks(row.id, body.storage_ids);

  return apiOk({ id: row.id });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const body = (await req.json().catch(() => ({}))) as GroupBody & { id?: number };
  if (!body.id) return apiError('缺少角色组 id', 422);

  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = body.name.trim();
    if (!name) return apiError('角色组名称不能为空', 422);
    patch.name = name;
  }
  if (body.max_capacity !== undefined) patch.maxCapacity = Math.max(0, Number(body.max_capacity) || 0);
  if (body.max_file_size !== undefined) patch.maxFileSize = Math.max(0, Number(body.max_file_size) || 0);
  if (body.allowed_ext !== undefined) patch.allowedExt = body.allowed_ext.trim();
  if (body.rate_per_min !== undefined) patch.ratePerMin = Math.max(0, Number(body.rate_per_min) || 0);
  if (body.rate_per_hour !== undefined) patch.ratePerHour = Math.max(0, Number(body.rate_per_hour) || 0);
  if (body.rate_per_day !== undefined) patch.ratePerDay = Math.max(0, Number(body.rate_per_day) || 0);
  if (body.max_concurrent !== undefined) patch.maxConcurrent = Math.max(0, Number(body.max_concurrent) || 0);
  if (body.min_width !== undefined) patch.minWidth = Math.max(0, Number(body.min_width) || 0);
  if (body.compress_quality !== undefined) patch.compressQuality = Math.min(100, Math.max(0, Number(body.compress_quality) || 0));
  if (body.max_edge !== undefined) patch.maxEdge = Math.max(0, Number(body.max_edge) || 0);
  if (body.convert_webp !== undefined) patch.convertWebp = body.convert_webp ? 1 : 0;
  if (body.strip_exif !== undefined) patch.stripExif = body.strip_exif ? 1 : 0;
  if (body.need_review !== undefined) patch.needReview = body.need_review ? 1 : 0;
  if (body.bind_domain !== undefined) {
    patch.bindDomain = String(body.bind_domain).trim().replace(/^https?:\/\//, '').replace(/\/+$/, '').slice(0, 120);
  }
  if (body.max_width !== undefined) patch.maxWidth = Math.max(0, Number(body.max_width) || 0);
  if (body.min_height !== undefined) patch.minHeight = Math.max(0, Number(body.min_height) || 0);
  if (body.max_height !== undefined) patch.maxHeight = Math.max(0, Number(body.max_height) || 0);
  if (body.allow_guest !== undefined) patch.allowGuest = body.allow_guest ? 1 : 0;
  if (body.retention_days !== undefined) patch.retentionDays = Math.max(0, Number(body.retention_days) || 0);
  if (body.permissions !== undefined) patch.permissions = serializePermissions(body.permissions);
  if (body.is_default) {
    await db.update(roleGroups).set({ isDefault: 0 }).run();
    patch.isDefault = 1;
  }

  if (Object.keys(patch).length > 0) {
    await db.update(roleGroups).set(patch).where(eq(roleGroups.id, body.id)).run();
  }
  if (Array.isArray(body.storage_ids)) await replaceStorageLinks(body.id, body.storage_ids);

  return apiOk({ id: body.id });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!id) return apiError('缺少角色组 id', 422);

  const [group] = await db.select().from(roleGroups).where(eq(roleGroups.id, id)).limit(1);
  if (!group) return apiError('角色组不存在', 404);
  if (group.isDefault) return apiError('默认角色组不能删除');

  const [used] = await db.select({ c: sql<number>`count(*)` }).from(users).where(eq(users.roleGroupId, id));
  if (Number(used?.c ?? 0) > 0) return apiError('该角色组下还有用户，请先调整用户所属角色组');

  await db.delete(storageRoleGroup).where(eq(storageRoleGroup.roleGroupId, id)).run();
  await db.delete(roleGroups).where(eq(roleGroups.id, id)).run();
  return apiOk({ id });
}

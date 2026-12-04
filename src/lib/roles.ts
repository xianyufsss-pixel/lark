import { and, eq } from 'drizzle-orm';
import { db } from './db';
import { roleGroups, storageRoleGroup, storages, type RoleGroup, type StorageRow, type User } from './db/schema';

export async function getRoleGroup(id: number): Promise<RoleGroup | null> {
  const [row] = await db.select().from(roleGroups).where(eq(roleGroups.id, id)).limit(1);
  return row ?? null;
}

export async function storagesForRole(roleGroupId: number): Promise<StorageRow[]> {
  const links = await db
    .select()
    .from(storageRoleGroup)
    .where(eq(storageRoleGroup.roleGroupId, roleGroupId));

  if (links.length === 0) {
    // 未配置关联时，角色组可使用全部启用的存储
    return db.select().from(storages).where(eq(storages.enabled, 1));
  }

  const ids = new Set(links.map((l) => l.storageId));
  const all = await db.select().from(storages).where(eq(storages.enabled, 1));
  return all.filter((s) => ids.has(s.id));
}

export async function resolveStorage(user: User, requestedId?: number | null) {
  const list = await storagesForRole(user.roleGroupId);
  if (list.length === 0) return null;
  if (requestedId) return list.find((s) => s.id === requestedId) ?? null;
  return list.find((s) => s.isDefault === 1) ?? list[0];
}

export function allowedExtensions(group: RoleGroup | null): string[] {
  return (group?.allowedExt || 'jpg,jpeg,png,gif,webp,avif')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** 角色组的细粒度开关，缺省视为全部允许，避免升级后老数据被误锁 */
export type GroupPermissions = {
  allow_public: boolean;
  allow_album_password: boolean;
  allow_original_download: boolean;
};

const DEFAULT_PERMISSIONS: GroupPermissions = {
  allow_public: true,
  allow_album_password: true,
  allow_original_download: true,
};

export function groupPermissions(group: RoleGroup | null): GroupPermissions {
  if (!group?.permissions) return { ...DEFAULT_PERMISSIONS };
  try {
    const parsed = JSON.parse(group.permissions) as Partial<GroupPermissions>;
    return {
      allow_public: parsed.allow_public !== false,
      allow_album_password: parsed.allow_album_password !== false,
      allow_original_download: parsed.allow_original_download !== false,
    };
  } catch {
    return { ...DEFAULT_PERMISSIONS };
  }
}

export async function storageLinkExists(storageId: number, roleGroupId: number) {
  const [row] = await db
    .select()
    .from(storageRoleGroup)
    .where(and(eq(storageRoleGroup.storageId, storageId), eq(storageRoleGroup.roleGroupId, roleGroupId)))
    .limit(1);
  return !!row;
}

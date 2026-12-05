import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from './db';
import { albums, images, subscriptions, type User } from './db/schema';
import { getRoleGroup } from './roles';

export async function loadProfile(user: User) {
  const group = await getRoleGroup(user.roleGroupId);

  const [stat] = await db
    .select({
      count: sql<number>`count(*)`,
      size: sql<number>`coalesce(sum(${images.size}), 0)`,
    })
    .from(images)
    .where(and(eq(images.userId, user.id), isNull(images.deletedAt)));

  // 有效订阅叠加容量奖励
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, user.id)).limit(1);
  const subActive = sub && (!sub.expiresAt || sub.expiresAt > Date.now());
  const bonus = subActive ? sub.bonusCapacity : 0;
  const baseMax = group?.maxCapacity ?? 0;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar || '',
    is_admin: !!user.isAdmin,
    capacity_used: Number(stat?.size ?? 0),
    capacity_max: baseMax > 0 ? baseMax + bonus : bonus,
    image_count: Number(stat?.count ?? 0),
    max_file_size: group?.maxFileSize ?? 0,
    role_group: group ? { id: group.id, name: group.name } : null,
    vip: subActive ? { plan_id: sub.planId, expires_at: sub.expiresAt } : null,
  };
}

/** 有效容量上限 = 角色组容量 + 未过期订阅的容量奖励；0 表示不限 */
export async function getEffectiveCapacity(userId: number, groupMax: number) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1);
  const bonus = sub && (!sub.expiresAt || sub.expiresAt > Date.now()) ? sub.bonusCapacity : 0;
  if (groupMax <= 0) return bonus;
  return groupMax + bonus;
}

export async function loadAlbums(userId: number) {
  const rows = await db
    .select({
      id: albums.id,
      name: albums.name,
      isPublic: albums.isPublic,
      hasPassword: sql<number>`(case when ${albums.password} != '' then 1 else 0 end)`,
      coverImageId: albums.coverImageId,
      createdAt: albums.createdAt,
      count: sql<number>`(select count(*) from images i where i.album_id = albums.id and i.deleted_at is null)`,
      coverPath: sql<
        string | null
      >`(select pathname from images i where i.album_id = albums.id and i.deleted_at is null and (${albums.coverImageId} is null or i.id = ${albums.coverImageId}) order by i.id desc limit 1)`,
    })
    .from(albums)
    .where(eq(albums.userId, userId))
    .orderBy(desc(albums.createdAt));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    is_public: !!r.isPublic,
    has_password: Number(r.hasPassword ?? 0) > 0,
    cover_image_id: r.coverImageId,
    cover_path: r.coverPath,
    created_at: r.createdAt,
    image_count: Number(r.count ?? 0),
  }));
}

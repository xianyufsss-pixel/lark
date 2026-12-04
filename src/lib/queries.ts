import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from './db';
import { albums, images, type User } from './db/schema';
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

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar || '',
    is_admin: !!user.isAdmin,
    capacity_used: Number(stat?.size ?? 0),
    capacity_max: group?.maxCapacity ?? 0,
    image_count: Number(stat?.count ?? 0),
    max_file_size: group?.maxFileSize ?? 0,
    role_group: group ? { id: group.id, name: group.name } : null,
  };
}

export async function loadAlbums(userId: number) {
  const rows = await db
    .select({
      id: albums.id,
      name: albums.name,
      isPublic: albums.isPublic,
      hasPassword: sql<number>`(case when ${albums.password} != '' then 1 else 0 end)`,
      createdAt: albums.createdAt,
      count: sql<number>`(select count(*) from images i where i.album_id = albums.id and i.deleted_at is null)`,
    })
    .from(albums)
    .where(eq(albums.userId, userId))
    .orderBy(desc(albums.createdAt));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    is_public: !!r.isPublic,
    has_password: Number(r.hasPassword ?? 0) > 0,
    created_at: r.createdAt,
    image_count: Number(r.count ?? 0),
  }));
}

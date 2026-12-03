import { NextRequest } from 'next/server';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { roleGroups, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可访问', 403);

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      isAdmin: users.isAdmin,
      status: users.status,
      capacityUsed: users.capacityUsed,
      createdAt: users.createdAt,
      roleGroupId: users.roleGroupId,
      roleGroupName: roleGroups.name,
      imageCount: sql<number>`(select count(*) from images i where i.user_id = users.id and i.deleted_at is null)`,
    })
    .from(users)
    .leftJoin(roleGroups, eq(users.roleGroupId, roleGroups.id))
    .orderBy(desc(users.createdAt));

  const groups = await db.select().from(roleGroups);

  return apiOk({
    data: rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      is_admin: !!u.isAdmin,
      status: u.status,
      capacity_used: u.capacityUsed,
      image_count: Number(u.imageCount ?? 0),
      created_at: u.createdAt,
      role_group_id: u.roleGroupId,
      role_group_name: u.roleGroupName,
    })),
    role_groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      max_capacity: g.maxCapacity,
      max_file_size: g.maxFileSize,
      rate_per_min: g.ratePerMin,
      allowed_ext: g.allowedExt,
    })),
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可操作', 403);

  const body = (await req.json().catch(() => ({}))) as {
    id?: number;
    role_group_id?: number;
    status?: string;
  };
  if (!body.id) return apiError('缺少用户 id', 422);

  const patch: Record<string, unknown> = {};
  if (body.role_group_id) patch.roleGroupId = Number(body.role_group_id);
  if (body.status && ['active', 'disabled'].includes(body.status)) patch.status = body.status;
  if (Object.keys(patch).length === 0) return apiError('没有需要更新的字段', 422);

  const [updated] = await db.update(users).set(patch).where(eq(users.id, body.id)).returning();
  if (!updated) return apiError('用户不存在', 404);

  return apiOk({ id: updated.id, role_group_id: updated.roleGroupId, status: updated.status });
}

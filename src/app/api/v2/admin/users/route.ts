import { NextRequest } from 'next/server';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { auditLogs, images, roleGroups, users } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';
import { hashPassword } from '@/lib/crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function adminGuard(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return { error: apiError('未授权', 401) };
  if (!auth.user.isAdmin) return { error: apiError('仅管理员可访问', 403) };
  return { auth };
}

export async function GET(req: NextRequest) {
  const guard = await adminGuard(req);
  if (guard.error) return guard.error;

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      isAdmin: users.isAdmin,
      isGuest: users.isGuest,
      status: users.status,
      capacityUsed: users.capacityUsed,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
      roleGroupId: users.roleGroupId,
      roleGroupName: roleGroups.name,
      imageCount: sql<number>`(select count(*) from images i where i.user_id = users.id and i.deleted_at is null)`,
    })
    .from(users)
    .leftJoin(roleGroups, eq(users.roleGroupId, roleGroups.id))
    .orderBy(desc(users.createdAt));

  const groups = await db.select().from(roleGroups).orderBy(roleGroups.id);

  return apiOk({
    data: rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      is_admin: !!u.isAdmin,
      is_guest: !!u.isGuest,
      status: u.status,
      capacity_used: u.capacityUsed,
      image_count: Number(u.imageCount ?? 0),
      last_login_at: u.lastLoginAt,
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
      rate_per_day: g.ratePerDay,
      allowed_ext: g.allowedExt,
    })),
  });
}

export async function PATCH(req: NextRequest) {
  const guard = await adminGuard(req);
  if (guard.error) return guard.error;
  const operator = guard.auth!.user;

  const body = (await req.json().catch(() => ({}))) as {
    id?: number;
    role_group_id?: number;
    status?: string;
    is_admin?: boolean;
    password?: string;
  };
  if (!body.id) return apiError('缺少用户 id', 422);

  const [target] = await db.select().from(users).where(eq(users.id, body.id)).limit(1);
  if (!target) return apiError('用户不存在', 404);
  if (target.isGuest) return apiError('内置访客账号不可修改，请到「设置 → 游客上传」调整配额');

  const patch: Record<string, unknown> = {};
  if (body.role_group_id) patch.roleGroupId = Number(body.role_group_id);
  if (body.status && ['active', 'disabled'].includes(body.status)) patch.status = body.status;
  if (typeof body.is_admin === 'boolean') {
    if (target.id === operator.id && !body.is_admin) return apiError('不能取消自己的管理员权限');
    patch.isAdmin = body.is_admin ? 1 : 0;
  }
  if (body.password) {
    if (body.password.length < 6) return apiError('密码至少 6 位', 422);
    patch.password = hashPassword(body.password);
  }

  if (Object.keys(patch).length === 0) return apiError('没有需要更新的字段', 422);

  const [updated] = await db.update(users).set(patch).where(eq(users.id, body.id)).returning();

  db.insert(auditLogs)
    .values({
      userId: operator.id,
      action: 'admin.user.update',
      target: `user:${updated.id}`,
      createdAt: Date.now(),
    })
    .run();

  logAction({ userId: operator.id, action: 'admin.user.update', target: `#${body.id}`, req });
  return apiOk({
    id: updated.id,
    role_group_id: updated.roleGroupId,
    status: updated.status,
    is_admin: !!updated.isAdmin,
  });
}

export async function DELETE(req: NextRequest) {
  const guard = await adminGuard(req);
  if (guard.error) return guard.error;
  const operator = guard.auth!.user;

  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!id) return apiError('缺少用户 id', 422);
  if (id === operator.id) return apiError('不能删除自己');

  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!target) return apiError('用户不存在', 404);
  if (target.isGuest) return apiError('内置访客账号不可删除');

  const [hasImages] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .where(eq(images.userId, id));

  if (Number(hasImages?.c ?? 0) > 0) {
    return apiError('该用户还有图片，建议先停用账号而不是删除');
  }

  await db.delete(users).where(eq(users.id, id)).run();
  db.insert(auditLogs)
    .values({ userId: operator.id, action: 'admin.user.delete', target: `user:${id}`, createdAt: Date.now() })
    .run();

  logAction({ userId: operator.id, action: 'admin.user.delete', target: `#${id}`, req });
  return apiOk({ id });
}

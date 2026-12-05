import { NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { getRoleGroup } from '@/lib/roles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 兰空客户端会先请求 profile 校验令牌，这里给出同构的响应 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) {
    return Response.json({ status: false, message: '未授权', code: '401' }, { status: 401 });
  }

  const user = auth.user;
  const group = await getRoleGroup(user.roleGroupId);
  const [row] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .where(sql`${images.userId} = ${user.id} and ${images.deletedAt} is null`);

  return Response.json({
    status: true,
    message: 'ok',
    data: {
      id: user.id,
      name: user.name,
      email: user.email,
      capacity: group?.maxCapacity ?? 0,
      used_capacity: user.capacityUsed,
      image_num: Number(row?.c ?? 0),
      group: group ? { id: group.id, name: group.name } : null,
      is_admin: !!user.isAdmin,
    },
  });
}

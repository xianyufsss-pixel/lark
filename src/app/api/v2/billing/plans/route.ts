import { asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { plans } from '@/lib/db/schema';
import { apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 公开：可用套餐列表 */
export async function GET() {
  const rows = await db
    .select()
    .from(plans)
    .where(eq(plans.enabled, 1))
    .orderBy(asc(plans.sortOrder), asc(plans.id));
  return apiOk({
    data: rows.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: p.price,
      days: p.days,
      bonus_capacity: p.bonusCapacity,
    })),
  });
}

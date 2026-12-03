import { NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { storagesForRole } from '@/lib/roles';
import { encryptJSON, decryptJSON } from '@/lib/crypto';
import { getDriver } from '@/lib/drivers';
import { apiError, apiOk } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SECRET_KEYS = ['accessKeyId', 'secretAccessKey'];

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const rows = await storagesForRole(auth.user.roleGroupId);

  return apiOk({
    data: rows.map((s) => {
      const cfg = decryptJSON<Record<string, unknown>>(s.config);
      const safe: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(cfg)) {
        if (!SECRET_KEYS.includes(k)) safe[k] = v;
      }
      return {
        id: s.id,
        name: s.name,
        driver: s.driver,
        config: safe,
        public_url: s.publicUrl,
        path_template: s.pathTemplate,
        is_default: !!s.isDefault,
      };
    }),
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可添加存储', 403);

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    driver?: 'local' | 's3';
    config?: Record<string, unknown>;
    public_url?: string;
    path_template?: string;
    is_default?: boolean;
  };

  const name = body.name?.trim();
  if (!name) return apiError('请填写存储名称', 422);
  if (body.driver !== 's3' && body.driver !== 'local') return apiError('驱动类型仅支持 local 或 s3', 422);

  if (body.driver === 's3') {
    const c = body.config ?? {};
    if (!c.bucket || !c.accessKeyId || !c.secretAccessKey) {
      return apiError('S3 存储需要 bucket、accessKeyId、secretAccessKey', 422);
    }
  }

  if (body.is_default) {
    db.update(storages).set({ isDefault: 0 }).run();
  }

  const [created] = await db
    .insert(storages)
    .values({
      name,
      driver: body.driver,
      config: encryptJSON(body.config ?? {}),
      publicUrl: (body.public_url || '').trim(),
      pathTemplate: body.path_template?.trim() || '{Y}/{m}/{d}/{hash}.{ext}',
      isDefault: body.is_default ? 1 : 0,
      enabled: 1,
      createdAt: Date.now(),
    })
    .returning();

  return apiOk({ id: created.id, name: created.name, driver: created.driver });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可删除存储', 403);

  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!id) return apiError('缺少存储 id', 422);

  const [count] = await db
    .select({ c: sql<number>`count(*)` })
    .from(images)
    .where(eq(images.storageId, id));

  if (Number(count?.c ?? 0) > 0) {
    return apiError(`该存储下还有 ${count.c} 张图片，请先迁移或删除后再移除`);
  }

  const [row] = await db.select().from(storages).where(eq(storages.id, id)).limit(1);
  if (!row) return apiError('存储不存在', 404);
  if (row.driver === 'local') return apiError('默认本地存储不可删除');

  const driver = getDriver(row);
  void driver;

  await db.delete(storages).where(eq(storages.id, id));
  return apiOk({ id, deleted: true });
}

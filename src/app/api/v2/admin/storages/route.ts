import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storageRoleGroup, storages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { decryptJSON, encryptJSON } from '@/lib/crypto';
import { getDriver } from '@/lib/drivers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type StorageConfig = {
  endpoint?: string;
  region?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle?: boolean;
  cdnUrl?: string;
};

function maskConfig(storage: { driver: string; config: string }) {
  const cfg = decryptJSON<StorageConfig>(storage.config);
  return {
    endpoint: cfg.endpoint || '',
    region: cfg.region || '',
    bucket: cfg.bucket || '',
    access_key_id: cfg.accessKeyId ? `${cfg.accessKeyId.slice(0, 4)}****` : '',
    force_path_style: cfg.forcePathStyle ?? true,
    cdn_url: cfg.cdnUrl || '',
    has_secret: !!cfg.secretAccessKey,
  };
}

function mergeConfig(body: Record<string, unknown>, previous?: StorageConfig): StorageConfig {
  const raw = (body.config || {}) as Record<string, unknown>;
  const secret = String(raw.secret_access_key ?? raw.secretAccessKey ?? '').trim();
  const accessKey = String(raw.access_key_id ?? raw.accessKeyId ?? '').trim();

  return {
    endpoint: String(raw.endpoint ?? previous?.endpoint ?? '').trim(),
    region: String(raw.region ?? previous?.region ?? '').trim(),
    bucket: String(raw.bucket ?? previous?.bucket ?? '').trim(),
    accessKeyId: accessKey || previous?.accessKeyId || '',
    // 前端留空表示不改动已有密钥
    secretAccessKey: secret || previous?.secretAccessKey || '',
    forcePathStyle: raw.force_path_style !== undefined ? !!raw.force_path_style : (previous?.forcePathStyle ?? true),
    cdnUrl: String(raw.cdn_url ?? raw.cdnUrl ?? previous?.cdnUrl ?? '').trim(),
  };
}

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);

  const rows = await db.select().from(storages).orderBy(storages.id);
  const links = await db.select().from(storageRoleGroup);
  const counts = await db
    .select({ storageId: images.storageId, c: sql<number>`count(*)` })
    .from(images)
    .where(sql`${images.deletedAt} is null`)
    .groupBy(images.storageId);
  const countMap = new Map(counts.map((c) => [c.storageId, Number(c.c)]));

  return apiOk(
    rows.map((s) => ({
      id: s.id,
      name: s.name,
      driver: s.driver,
      public_url: s.publicUrl,
      path_template: s.pathTemplate,
      is_default: !!s.isDefault,
      enabled: !!s.enabled,
      config: maskConfig(s),
      role_group_ids: links.filter((l) => l.storageId === s.id).map((l) => l.roleGroupId),
      image_count: countMap.get(s.id) ?? 0,
    })),
  );
}

async function syncLinks(storageId: number, roleGroupIds: number[]) {
  await db.delete(storageRoleGroup).where(eq(storageRoleGroup.storageId, storageId));
  for (const groupId of [...new Set(roleGroupIds.filter((n) => Number.isFinite(n) && n > 0))]) {
    await db.insert(storageRoleGroup).values({ storageId, roleGroupId: groupId }).run();
  }
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name || '').trim();
  const driver = String(body.driver || 'local');
  if (!name) return apiError('存储名称不能为空', 422);
  if (!['local', 's3'].includes(driver)) return apiError('不支持的驱动类型', 422);

  const config = mergeConfig(body);
  if (driver === 's3') {
    if (!config.bucket) return apiError('S3 兼容存储需要填写 Bucket', 422);
    if (!config.endpoint) return apiError('S3 兼容存储需要填写 Endpoint', 422);
  }

  const isDefault = !!body.is_default;
  if (isDefault) await db.update(storages).set({ isDefault: 0 }).run();

  const [row] = await db
    .insert(storages)
    .values({
      name,
      driver,
      config: encryptJSON(config),
      publicUrl: String(body.public_url || '').trim(),
      pathTemplate: String(body.path_template || '{Y}/{m}/{d}/{hash}.{ext}').trim(),
      isDefault: isDefault ? 1 : 0,
      enabled: body.enabled === false ? 0 : 1,
      createdAt: Date.now(),
    })
    .returning();

  if (Array.isArray(body.role_group_ids)) await syncLinks(row.id, body.role_group_ids as number[]);

  return apiOk({ id: row.id, config: maskConfig(row) });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = Number(body.id);
  if (!id) return apiError('缺少存储 id', 422);

  const [row] = await db.select().from(storages).where(eq(storages.id, id)).limit(1);
  if (!row) return apiError('存储不存在', 404);

  const previous = decryptJSON<StorageConfig>(row.config);
  const driver = body.driver ? String(body.driver) : row.driver;
  if (!['local', 's3'].includes(driver)) return apiError('不支持的驱动类型', 422);

  const config = body.config ? mergeConfig(body, previous) : previous;
  const patch: Record<string, unknown> = {
    driver,
    config: encryptJSON(config),
  };

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) return apiError('存储名称不能为空', 422);
    patch.name = name;
  }
  if (body.public_url !== undefined) patch.publicUrl = String(body.public_url).trim();
  if (body.path_template !== undefined) {
    const tpl = String(body.path_template).trim();
    if (!tpl.includes('{hash}') && !tpl.includes('{name}')) {
      return apiError('路径模板必须包含 {hash} 或 {name}，否则同名文件会互相覆盖', 422);
    }
    patch.pathTemplate = tpl;
  }
  if (body.enabled !== undefined) patch.enabled = body.enabled ? 1 : 0;
  if (body.is_default) {
    await db.update(storages).set({ isDefault: 0 }).run();
    patch.isDefault = 1;
  }

  await db.update(storages).set(patch).where(eq(storages.id, id)).run();
  if (Array.isArray(body.role_group_ids)) await syncLinks(id, body.role_group_ids as number[]);

  return apiOk({ id });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!id) return apiError('缺少存储 id', 422);

  const [used] = await db.select({ c: sql<number>`count(*)` }).from(images).where(eq(images.storageId, id));
  if (Number(used?.c ?? 0) > 0) {
    return apiError('该存储下仍有图片，不能删除。可先迁移图片或停用该存储。');
  }

  await db.delete(storageRoleGroup).where(eq(storageRoleGroup.storageId, id)).run();
  await db.delete(storages).where(eq(storages.id, id)).run();
  return apiOk({ id });
}

/** 连通性测试：写入一个 1×1 PNG 再删除 */
export async function PUT(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  let driverType = String(body.driver || 'local');
  let config: StorageConfig;
  let publicUrl = String(body.public_url || '');

  if (body.id) {
    const [row] = await db.select().from(storages).where(eq(storages.id, Number(body.id))).limit(1);
    if (!row) return apiError('存储不存在', 404);
    driverType = row.driver;
    publicUrl = row.publicUrl;
    config = body.config ? mergeConfig(body, decryptJSON<StorageConfig>(row.config)) : decryptJSON(row.config);
  } else {
    config = mergeConfig(body);
  }

  const probeKey = `__lark_probe/${Date.now()}-${Math.random().toString(16).slice(2)}.png`;
  try {
    const driver = getDriver({
      id: 0,
      name: 'probe',
      driver: driverType,
      config: encryptJSON(config),
      publicUrl,
      pathTemplate: '',
      isDefault: 0,
      enabled: 1,
      createdAt: 0,
    });
    const png = await sharp({
      create: { width: 2, height: 2, channels: 3, background: '#5b54ff' },
    })
      .png()
      .toBuffer();

    const started = Date.now();
    await driver.put(probeKey, png, 'image/png');
    const exists = await driver.exists(probeKey);
    const readBack = await driver.get(probeKey);
    await driver.delete(probeKey);

    return apiOk({
      ok: exists && readBack.length > 0,
      latency_ms: Date.now() - started,
      message: '写入、读取、删除均成功',
    });
  } catch (err) {
    return apiError(`连接失败：${err instanceof Error ? err.message : '未知错误'}`);
  }
}

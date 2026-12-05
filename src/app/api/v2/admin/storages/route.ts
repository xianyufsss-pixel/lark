import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images, storageRoleGroup, storages } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { decryptJSON, encryptJSON } from '@/lib/crypto';
import { probeStorage } from '@/lib/health';
import { getDriver } from '@/lib/drivers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type StorageConfig = {
  // S3 兼容
  endpoint?: string;
  region?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle?: boolean;
  cdnUrl?: string;
  // FTP / SFTP
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  privateKey?: string;
  secure?: boolean;
  // WebDAV
  url?: string;
  username?: string;
  // 七牛
  zone?: string;
  accessKey?: string;
  secretKey?: string;
  // 又拍云
  operator?: string;
  // 通用
  basePath?: string;
};

const DRIVERS = ['local', 's3', 'ftp', 'sftp', 'webdav', 'qiniu', 'upyun'] as const;
type DriverName = (typeof DRIVERS)[number];

/** 前端只拿到「是否已设置」，密码类字段永不回显 */
function maskConfig(storage: { driver: string; config: string }) {
  const cfg = decryptJSON<StorageConfig>(storage.config);
  if (storage.driver === 's3') {
    return {
      endpoint: cfg.endpoint || '',
      region: cfg.region || '',
      bucket: cfg.bucket || '',
      access_key_id: cfg.accessKeyId || '',
      force_path_style: cfg.forcePathStyle ?? true,
      cdn_url: cfg.cdnUrl || '',
      has_secret: !!cfg.secretAccessKey,
    };
  }
  if (storage.driver === 'ftp') {
    return {
      host: cfg.host || '',
      port: cfg.port ?? 21,
      user: cfg.user || '',
      secure: !!cfg.secure,
      basePath: cfg.basePath || '',
      has_secret: !!cfg.password,
    };
  }
  if (storage.driver === 'sftp') {
    return {
      host: cfg.host || '',
      port: cfg.port ?? 22,
      user: cfg.user || '',
      basePath: cfg.basePath || '',
      has_secret: !!cfg.password,
      has_private_key: !!cfg.privateKey,
    };
  }
  if (storage.driver === 'webdav') {
    return {
      url: cfg.url || '',
      username: cfg.username || '',
      basePath: cfg.basePath || '',
      has_secret: !!cfg.password,
    };
  }
  if (storage.driver === 'qiniu') {
    return {
      bucket: cfg.bucket || '',
      zone: cfg.zone || 'z0',
      access_key_id: cfg.accessKey || '',
      basePath: cfg.basePath || '',
      has_secret: !!cfg.secretKey,
    };
  }
  if (storage.driver === 'upyun') {
    return {
      bucket: cfg.bucket || '',
      username: cfg.operator || '',
      basePath: cfg.basePath || '',
      has_secret: !!cfg.password,
    };
  }
  return {};
}

/**
 * 按驱动类型挑选字段落库。
 * 密码类字段前端留空 = 保留旧值（编辑时不需要重新输入密码）。
 */
function mergeConfig(driver: DriverName, body: Record<string, unknown>, previous?: StorageConfig): StorageConfig {
  const raw = (body.config || {}) as Record<string, unknown>;
  const str = (keys: string[], fallback = '') => {
    for (const k of keys) {
      const v = raw[k];
      if (v !== undefined && v !== null) return String(v).trim();
    }
    return fallback;
  };
  const keep = (keys: string[], prev?: string) => {
    for (const k of keys) {
      const v = raw[k];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return prev || '';
  };
  const num = (keys: string[], fallback: number) => {
    for (const k of keys) {
      const n = Number(raw[k]);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return fallback;
  };

  if (driver === 's3') {
    return {
      endpoint: str(['endpoint'], previous?.endpoint || ''),
      region: str(['region'], previous?.region || ''),
      bucket: str(['bucket'], previous?.bucket || ''),
      accessKeyId: keep(['access_key_id', 'accessKeyId'], previous?.accessKeyId),
      secretAccessKey: keep(['secret_access_key', 'secretAccessKey'], previous?.secretAccessKey),
      forcePathStyle:
        raw.force_path_style !== undefined ? !!raw.force_path_style : (previous?.forcePathStyle ?? true),
      cdnUrl: str(['cdn_url', 'cdnUrl'], previous?.cdnUrl || ''),
    };
  }

  if (driver === 'ftp') {
    return {
      host: str(['host'], previous?.host || ''),
      port: num(['port'], previous?.port ?? 21),
      user: str(['user', 'username'], previous?.user || ''),
      password: keep(['password'], previous?.password),
      secure: raw.secure !== undefined ? !!raw.secure : (previous?.secure ?? false),
      basePath: str(['basePath', 'base_path'], previous?.basePath || ''),
    };
  }

  if (driver === 'sftp') {
    return {
      host: str(['host'], previous?.host || ''),
      port: num(['port'], previous?.port ?? 22),
      user: str(['user', 'username'], previous?.user || ''),
      password: keep(['password'], previous?.password),
      privateKey: keep(['privateKey', 'private_key'], previous?.privateKey),
      basePath: str(['basePath', 'base_path'], previous?.basePath || ''),
    };
  }

  if (driver === 'webdav') {
    return {
      url: str(['url', 'endpoint'], previous?.url || ''),
      username: str(['username', 'user'], previous?.username || ''),
      password: keep(['password'], previous?.password),
      basePath: str(['basePath', 'base_path'], previous?.basePath || ''),
    };
  }

  if (driver === 'qiniu') {
    return {
      bucket: str(['bucket'], previous?.bucket || ''),
      zone: str(['zone'], previous?.zone || 'z0'),
      accessKey: keep(['access_key_id', 'accessKey'], previous?.accessKey),
      secretKey: keep(['secret_access_key', 'secretKey'], previous?.secretKey),
      basePath: str(['basePath', 'base_path'], previous?.basePath || ''),
    };
  }

  if (driver === 'upyun') {
    return {
      bucket: str(['bucket'], previous?.bucket || ''),
      operator: str(['username', 'operator'], previous?.operator || ''),
      password: keep(['password'], previous?.password),
      basePath: str(['basePath', 'base_path'], previous?.basePath || ''),
    };
  }

  return {};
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
  if (!DRIVERS.includes(driver as DriverName)) return apiError('不支持的驱动类型', 422);

  const config = mergeConfig(driver as DriverName, body);
  if (driver === 's3') {
    if (!config.bucket) return apiError('S3 兼容存储需要填写 Bucket', 422);
    if (!config.endpoint) return apiError('S3 兼容存储需要填写 Endpoint', 422);
  }
  if ((driver === 'ftp' || driver === 'sftp') && !config.host) {
    return apiError('请填写主机地址', 422);
  }
  if (driver === 'webdav' && !config.url) return apiError('请填写 WebDAV 服务地址', 422);
  if ((driver === 'qiniu' || driver === 'upyun') && !config.bucket) return apiError('请填写 Bucket', 422);
  if (driver !== 'local' && driver !== 's3' && !String(body.public_url || '').trim()) {
    return apiError('这类存储需要填写公开访问域名，否则生成的链接无法直接访问', 422);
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
  if (!DRIVERS.includes(driver as DriverName)) {
    return apiError('不支持的驱动类型', 422);
  }

  const config = body.config ? mergeConfig(driver as DriverName, body, previous) : previous;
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
    const previous = decryptJSON<StorageConfig>(row.config);
    if (!body.driver) driverType = row.driver;
    if (!body.public_url) publicUrl = row.publicUrl;
    config = body.config ? mergeConfig(driverType as DriverName, body, previous) : previous;
  } else {
    config = mergeConfig(driverType as DriverName, body);
  }
  if (!DRIVERS.includes(driverType as DriverName)) return apiError('不支持的驱动类型', 422);

  const result = await probeStorage({ driver: driverType, config: encryptJSON(config), publicUrl } as never);
  if (!result.ok) return apiError(`连接失败：${result.message}`);
  return apiOk({ ok: true, latency_ms: result.latency, message: result.message });
}

import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { db } from './db';
import { storages, type StorageRow } from './db/schema';
import { getDriver } from './drivers';
import { getSetting, setSettings } from './settings';

export type HealthEntry = {
  id: number;
  name: string;
  driver: string;
  ok: boolean;
  /** 毫秒 */
  latency: number;
  message: string;
  checkedAt: number;
};

export type HealthSnapshot = {
  checkedAt: number;
  entries: HealthEntry[];
};

const KEY = 'storage_health';
/** 自动巡检间隔，避免每次进后台都去连一遍远端 */
const MIN_INTERVAL = 30 * 60_000;

function probePng() {
  return sharp({ create: { width: 2, height: 2, channels: 3, background: '#5b54ff' } }).png().toBuffer();
}

/** 写—读—删三步都过才算健康 */
export async function probeStorage(storage: Pick<StorageRow, 'driver' | 'config' | 'publicUrl'>) {
  const driver = getDriver({
    id: 0,
    name: 'probe',
    driver: storage.driver,
    config: storage.config,
    publicUrl: storage.publicUrl,
    pathTemplate: '',
    isDefault: 0,
    enabled: 1,
    createdAt: 0,
  });

  const key = `__lark_probe/${Date.now()}-${Math.random().toString(16).slice(2)}.png`;
  const started = Date.now();
  try {
    const png = await probePng();
    await driver.put(key, png, 'image/png');
    const exists = await driver.exists(key);
    const readBack = await driver.get(key);
    await driver.delete(key).catch(() => undefined);
    return { ok: exists && readBack.length > 0, latency: Date.now() - started, message: '写入、读取、删除均成功' };
  } catch (err) {
    return {
      ok: false,
      latency: Date.now() - started,
      message: err instanceof Error ? err.message : '未知错误',
    };
  }
}

export async function readHealth(): Promise<HealthSnapshot | null> {
  const raw = await getSetting(KEY, '');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as HealthSnapshot;
    if (!Array.isArray(parsed.entries)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** 巡检全部启用的存储，结果写入设置表供后台读取 */
export async function checkStorages(force = false): Promise<HealthSnapshot> {
  const prev = force ? null : await readHealth();
  if (prev && Date.now() - prev.checkedAt < MIN_INTERVAL) return prev;

  const rows = await db.select().from(storages).where(eq(storages.enabled, 1));
  const checkedAt = Date.now();

  const entries: HealthEntry[] = [];
  for (const row of rows) {
    const result = await probeStorage(row);
    entries.push({
      id: row.id,
      name: row.name,
      driver: row.driver,
      ok: result.ok,
      latency: result.latency,
      message: result.message,
      checkedAt,
    });
  }

  const snapshot: HealthSnapshot = { checkedAt, entries };
  await setSettings({ [KEY]: JSON.stringify(snapshot) }).catch(() => undefined);
  return snapshot;
}

/** 清理任务里顺带巡检，失败不影响清理 */
export async function checkStoragesQuietly() {
  try {
    return await checkStorages(false);
  } catch (err) {
    console.error('[health] 巡检失败', err);
    return null;
  }
}

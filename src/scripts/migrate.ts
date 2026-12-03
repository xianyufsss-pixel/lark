/**
 * 存储迁移：把某个存储下的图片整体搬到另一个存储。
 *
 * 用法：
 *   pnpm migrate --from 1 --to 2 --dry-run   # 先看要搬多少
 *   pnpm migrate --from 1 --to 2             # 真正执行
 *
 * 迁移会按目标存储的路径模板重新生成 key，逐张复制 → 更新数据库 → 删除旧文件。
 * 中途失败的图片会保持原状，可以重复执行（已迁走的不会再处理）。
 */
import { eq } from 'drizzle-orm';
import { db } from '../lib/db';
import { images, storages } from '../lib/db/schema';
import { getDriver } from '../lib/drivers';
import { buildPathname, sanitizePathname } from '../lib/utils';

function arg(name: string) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function flag(name: string) {
  return process.argv.includes(`--${name}`);
}

async function main() {
  const fromId = Number(arg('from'));
  const toId = Number(arg('to'));
  const dryRun = flag('dry-run');

  if (!fromId || !toId) {
    console.error('用法：pnpm migrate --from <存储ID> --to <存储ID> [--dry-run]');
    process.exit(1);
  }
  if (fromId === toId) {
    console.error('源存储与目标存储不能相同');
    process.exit(1);
  }

  const [from] = await db.select().from(storages).where(eq(storages.id, fromId)).limit(1);
  const [to] = await db.select().from(storages).where(eq(storages.id, toId)).limit(1);
  if (!from || !to) {
    console.error('存储不存在，请先在后台确认 ID');
    process.exit(1);
  }

  const rows = await db.select().from(images).where(eq(images.storageId, fromId));
  console.log(`[migrate] ${from.name} → ${to.name}，共 ${rows.length} 张${dryRun ? '（演练模式）' : ''}`);

  if (rows.length === 0) return;

  const fromDriver = getDriver(from);
  const toDriver = getDriver(to);

  let ok = 0;
  let failed = 0;

  for (const [index, image] of rows.entries()) {
    const pathname = sanitizePathname(
      buildPathname(to.pathTemplate, { hash: image.md5, ext: image.extension, name: image.md5 }),
    );
    const label = `[${index + 1}/${rows.length}] ${image.filename}`;

    if (dryRun) {
      console.log(`${label} → ${pathname}`);
      ok += 1;
      continue;
    }

    try {
      const body = await fromDriver.get(image.pathname);
      await toDriver.put(pathname, body, image.mimetype);

      await db
        .update(images)
        .set({ storageId: to.id, pathname })
        .where(eq(images.id, image.id))
        .run();

      // 数据库更新成功后再删旧文件；删失败只告警，不影响迁移结果
      try {
        await fromDriver.delete(image.pathname);
      } catch {
        console.warn(`${label} 旧文件删除失败，可稍后手动清理：${image.pathname}`);
      }

      ok += 1;
      if (index % 20 === 0) console.log(`${label} ✓`);
    } catch (err) {
      failed += 1;
      console.error(`${label} ✗ ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  console.log(`[migrate] 完成：成功 ${ok}，失败 ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[migrate] 中断：', err);
  process.exit(1);
});

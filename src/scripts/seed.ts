import { db } from '../lib/db';
import { users, storages, roleGroups } from '../lib/db/schema';
import { DATA_DIR } from '../lib/config';

async function main() {
  const userRows = await db.select().from(users);
  const storageRows = await db.select().from(storages);
  const groupRows = await db.select().from(roleGroups);

  console.log('数据库已就绪：', DATA_DIR);
  console.log(`角色组 ${groupRows.length} 个 / 存储 ${storageRows.length} 个 / 用户 ${userRows.length} 个`);
  for (const u of userRows) {
    console.log(`  - ${u.email}${u.isAdmin ? '（管理员）' : ''}`);
  }
  console.log(
    userRows.length === 0
      ? '未创建管理员，请检查环境变量后重新执行。'
      : '初始密码见 ADMIN_PASSWORD，若未设置则为 lark1234。',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

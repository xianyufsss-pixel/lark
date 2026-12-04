/**
 * 手动清理到期图片与过期分享。
 * 适合用系统 cron 定时调用；进程内已内置定时器，默认不需要执行。
 *
 *   pnpm cleanup
 */
import { runCleanup } from '../lib/cleanup';

runCleanup()
  .then((result) => {
    console.log(`清理完成：图片 ${result.images} 张，分享 ${result.shares} 条`);
    process.exit(0);
  })
  .catch((err) => {
    console.error('清理失败', err);
    process.exit(1);
  });

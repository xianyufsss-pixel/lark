/**
 * 服务进程启动时挂上到期清理任务。
 * 单实例够用；多实例部署时改用外部 cron 调 `pnpm cleanup` 并设置 LARK_DISABLE_CRON=1。
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startCleanupLoop } = await import('./lib/cleanup');
  startCleanupLoop();
}

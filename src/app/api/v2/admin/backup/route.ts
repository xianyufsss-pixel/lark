import { NextRequest } from 'next/server';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';
import { exportBackup, restoreBackup } from '@/lib/backup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** 导出：GET /api/v2/admin/backup?files=1 同时打包本地存储目录 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可导出备份', 403);

  const includeFiles = req.nextUrl.searchParams.get('files') === '1';
  logAction({ userId: auth.user.id, action: 'admin.backup.export', target: includeFiles ? '含文件' : '仅数据', req });

  return exportBackup(includeFiles);
}

/** 导入：POST /api/v2/admin/backup，body 为 zip 文件 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  if (!auth.user.isAdmin) return apiError('仅管理员可恢复备份', 403);

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return apiError('请上传备份 zip 文件（字段名 file）', 422);
  }
  if (file.size > 200 * 1024 * 1024) return apiError('备份文件过大（上限 200MB）', 413);

  try {
    const result = await restoreBackup(Buffer.from(await file.arrayBuffer()));
    logAction({
      userId: auth.user.id,
      action: 'admin.backup.restore',
      target: `${result.tables.length} 张表 / ${result.rows} 行`,
      req,
    });
    return apiOk({
      tables: result.tables,
      rows: result.rows,
      created_at: result.meta?.createdAt ?? null,
      site_name: result.meta?.siteName ?? null,
    });
  } catch (err) {
    return apiError(err instanceof Error ? err.message : '恢复失败', 422);
  }
}

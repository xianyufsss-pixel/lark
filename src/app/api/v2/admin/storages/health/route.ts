import { NextRequest } from 'next/server';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { checkStorages, readHealth } from '@/lib/health';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** 读取上次巡检结果 */
export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可查看', 403);
  return apiOk(await readHealth());
}

/** 立即巡检（会真实写入并删除一个 2×2 探针文件） */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const snapshot = await checkStorages(true);
  return apiOk(snapshot);
}

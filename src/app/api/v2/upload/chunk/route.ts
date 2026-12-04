import { NextRequest } from 'next/server';
import { getAuthFromRequest } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/utils';
import { receivedIndexes, safeUploadId, saveChunk } from '@/lib/chunks';
import { hit } from '@/lib/limits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** 单片上限 4MB；超过就是客户端逻辑有问题，直接拒绝 */
const MAX_CHUNK = 4 * 1024 * 1024;
const MAX_PARTS = 4000;

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);

  const uploadId = safeUploadId(new URL(req.url).searchParams.get('upload_id') || '');
  if (!uploadId) return apiError('upload_id 格式不正确', 422);

  const received = await receivedIndexes(auth.user.id, uploadId);
  return apiOk({
    upload_id: uploadId,
    received,
    uploaded_bytes: 0,
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth) return apiError('未授权', 401);
  const user = auth.user;

  // 每片都算一次请求，给个宽一点的闸门防止被打满
  const rate = hit(`chunk:${user.id}`, 600);
  if (!rate.ok) return apiError(`分片提交过于频繁，请 ${rate.retryAfter} 秒后重试`, 429);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError('请求体解析失败：请使用 multipart/form-data', 422);
  }

  const uploadId = safeUploadId(String(form.get('upload_id') ?? ''));
  if (!uploadId) return apiError('upload_id 格式不正确', 422);

  const index = Number(form.get('index'));
  const total = Number(form.get('total'));
  if (!Number.isInteger(index) || index < 0) return apiError('分片序号不合法', 422);
  if (!Number.isInteger(total) || total <= 0 || total > MAX_PARTS) return apiError('分片总数不合法', 422);
  if (index >= total) return apiError('分片序号超出总分片数', 422);

  const chunk = form.get('chunk');
  if (!(chunk instanceof File) || chunk.size === 0) return apiError('缺少分片内容', 422);
  if (chunk.size > MAX_CHUNK) return apiError('单片超过 4MB，请调整分片大小', 422);

  const buf = Buffer.from(await chunk.arrayBuffer());
  await saveChunk(user.id, uploadId, index, buf);

  const received = await receivedIndexes(user.id, uploadId);
  return apiOk({ upload_id: uploadId, index, received_count: received.length, total });
}

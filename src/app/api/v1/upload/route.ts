import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { auditLogs } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { acquireSlot } from '@/lib/limits';
import { uploadPreflight } from '@/lib/upload-preflight';
import { requestOrigin } from '@/lib/utils';
import { storageUrl } from '@/lib/drivers';
import { storeImage } from '@/lib/upload-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * 兰空图床（Lsky Pro）v1 兼容接口。
 * PicGo、Typora、uPic 等客户端里选「兰空图床」并把地址填成本站即可直接使用，
 * 无需改任何客户端配置。
 *
 * 响应格式遵循 Lsky：
 *   { status: true, message: '上传成功', data: { key, name, size, links: { url, markdown, html, bbcode, thumbnail_url } } }
 */
function lskyFail(message: string, code = '422') {
  return Response.json({ status: false, message, code }, { status: Number(code) });
}

export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return lskyFail('请求体解析失败：请使用 multipart/form-data', '422');
  }

  // Lsky 客户端允许把令牌放在表单里，优先用请求头
  const bodyToken = String(form.get('token') ?? '').trim();
  const auth =
    (await getAuthFromRequest(req)) ??
    (bodyToken
      ? await getAuthFromRequest(
          new NextRequest(req.url, { headers: { authorization: `Bearer ${bodyToken}` } }),
        )
      : null);

  if (!auth) return lskyFail('未授权：请在请求头携带 Bearer 令牌', '401');

  const user = auth.user;
  const gate = await uploadPreflight(user);
  if (!gate.ok) return lskyFail(gate.message, String(gate.status));

  const file = form.get('file') ?? form.get('image');
  if (!(file instanceof File) || file.size === 0) {
    return lskyFail('缺少有效文件：字段名应为 file', '422');
  }

  const slot = acquireSlot(`upload:${user.id}`, gate.group?.maxConcurrent ?? 0);
  if (!slot.ok) return lskyFail('同时处理的上传过多，请稍后重试', '429');

  let result;
  try {
    result = await storeImage({
      user,
      group: gate.group,
      file,
      albumId: null,
      storageId: Number(form.get('storage_id')) || null,
      isPublic: form.get('is_public') === undefined ? undefined : String(form.get('is_public')) !== '0',
      tags: String(form.get('tags') ?? ''),
    });
  } finally {
    slot.release();
  }

  if (!result.ok) return lskyFail(result.message, '422');

  if (!result.dedupe) {
    db.insert(auditLogs)
      .values({ userId: user.id, action: 'upload', target: `image:${result.image.id}`, createdAt: Date.now() })
      .run();
  }

  // 客户端（PicGo 等）需要绝对地址；内网部署时 requestOrigin 可能为空，退回请求自身的 origin
  const origin = requestOrigin(req) || req.nextUrl.origin;
  const raw = storageUrl(result.storage, result.image.pathname);
  const url = raw.startsWith('http') ? raw : `${origin}${raw}`;

  return Response.json({
    status: true,
    message: '上传成功',
    data: {
      key: result.image.pathname,
      name: result.image.filename,
      pathname: result.image.pathname,
      origin_name: result.image.filename,
      size: result.image.size,
      mimetype: result.image.mimetype,
      extension: result.image.extension,
      md5: result.image.md5,
      sha1: result.image.sha1,
      links: {
        url,
        html: `<img src="${url}" alt="${result.image.filename}" />`,
        bbcode: `[img]${url}[/img]`,
        markdown: `![${result.image.filename}](${url})`,
        thumbnail_url: `${url}?p=thumb`,
      },
    },
  });
}

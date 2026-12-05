import { NextRequest } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { images } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { logAction } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 批量重命名：只改展示文件名（filename），不改 pathname，外链保持不变。
 * template 支持占位符：{name} 原文件名（不含扩展）、{n} 序号（从 start 开始）、{ext} 扩展名。
 */
export async function POST(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);
  const body = (await req.json().catch(() => ({}))) as {
    ids?: number[];
    template?: string;
    start?: number;
  };
  const ids = (body.ids || []).map(Number).filter(Boolean).slice(0, 200);
  if (ids.length === 0) return apiError('请选择图片', 422);
  const template = (body.template || '').trim().slice(0, 120);
  if (!template) return apiError('请填写命名模板', 422);
  const start = Number.isFinite(Number(body.start)) ? Math.max(1, Number(body.start)) : 1;

  const rows = await db.select().from(images).where(inArray(images.id, ids)).all();
  // 按 id 升序保证序号稳定
  rows.sort((a, b) => a.id - b.id);

  let updated = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const dot = row.filename.lastIndexOf('.');
    const oldName = dot > 0 ? row.filename.slice(0, dot) : row.filename;
    const ext = dot > 0 ? row.filename.slice(dot + 1) : row.extension.replace(/^\./, '');
    const n = String(start + i).padStart(Math.max(2, String(start + rows.length - 1).length), '0');
    const nextName = template
      .replace(/\{name\}/g, oldName)
      .replace(/\{n\}/g, n)
      .replace(/\{ext\}/g, ext)
      .replace(/[<>/\\:*?"|]/g, '_')
      .trim()
      .slice(0, 200);
    if (!nextName) continue;
    const finalName = /\.[a-z0-9]+$/i.test(nextName) ? nextName : `${nextName}.${ext}`;
    db.update(images).set({ filename: finalName }).where(eq(images.id, row.id)).run();
    updated++;
  }

  try {
    logAction({ userId: auth.user.id, action: 'images.batch_rename', target: `${updated} 张` });
  } catch { /* ignore */ }
  return apiOk({ updated });
}

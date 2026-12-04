import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { roleGroups } from '@/lib/db/schema';
import { getAuthFromRequest } from '@/lib/auth';
import { apiError, apiOk } from '@/lib/utils';
import { encryptJSON } from '@/lib/crypto';
import { logAction } from '@/lib/audit';
import { prepareGuest } from '@/lib/guest';
import {
  DEFAULT_WATERMARK,
  getAllSettings,
  setSettings,
  type WatermarkPosition,
} from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POSITIONS: WatermarkPosition[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'center',
  'tile',
];

export async function GET(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可访问', 403);

  const map = await getAllSettings();
  return apiOk(redactMail(map));
}

/** 密码密文不下发前端，只告诉它「是否已设置」 */
function redactMail(map: Record<string, string>) {
  const { smtp_pass, ...rest } = map;
  return { ...rest, smtp_pass_set: smtp_pass ? '1' : '0' };
}

export async function PUT(req: NextRequest) {
  const auth = await getAuthFromRequest(req);
  if (!auth?.user.isAdmin) return apiError('仅管理员可操作', 403);

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Record<string, string> = {};

  if (body.site_name !== undefined) {
    const name = String(body.site_name).trim();
    if (!name) return apiError('站点名称不能为空', 422);
    patch.site_name = name.slice(0, 60);
  }
  if (body.site_description !== undefined) patch.site_description = String(body.site_description).slice(0, 200);
  if (body.allow_register !== undefined) patch.allow_register = body.allow_register ? '1' : '0';
  if (body.default_role_group !== undefined) {
    patch.default_role_group = String(Math.max(1, Number(body.default_role_group) || 1));
  }
  if (body.guest_upload !== undefined) patch.guest_upload = body.guest_upload ? '1' : '0';
  if (body.guest_captcha !== undefined) patch.guest_captcha = body.guest_captcha ? '1' : '0';
  if (body.guest_gallery !== undefined) patch.guest_gallery = body.guest_gallery ? '1' : '0';
  if (body.explore_enabled !== undefined) patch.explore_enabled = body.explore_enabled ? '1' : '0';
  if (body.home_showcase !== undefined) patch.home_showcase = body.home_showcase ? '1' : '0';
  if (body.guest_group_id !== undefined) {
    const id = Number(body.guest_group_id) || 0;
    if (id > 0) {
      const [group] = await db.select().from(roleGroups).where(eq(roleGroups.id, id)).limit(1);
      if (!group) return apiError('指定的游客角色组不存在', 422);
    }
    patch.guest_group_id = String(id);
  }

  if (body.email_verify !== undefined) patch.email_verify = body.email_verify ? '1' : '0';
  if (body.smtp_host !== undefined) patch.smtp_host = String(body.smtp_host).trim().slice(0, 160);
  if (body.smtp_port !== undefined) {
    patch.smtp_port = String(Math.min(65535, Math.max(1, Number(body.smtp_port) || 465)));
  }
  if (body.smtp_user !== undefined) patch.smtp_user = String(body.smtp_user).trim().slice(0, 160);
  if (body.smtp_pass !== undefined) {
    const pass = String(body.smtp_pass);
    // 留空表示不修改；否则整体加密后落库
    if (pass) patch.smtp_pass = encryptJSON({ secret: pass });
  }
  if (body.smtp_secure !== undefined) patch.smtp_secure = body.smtp_secure ? '1' : '0';
  if (body.mail_from !== undefined) patch.mail_from = String(body.mail_from).trim().slice(0, 160);
  if (body.mail_from_name !== undefined) patch.mail_from_name = String(body.mail_from_name).trim().slice(0, 60);

  if (body.anti_hotlink !== undefined) {
    const raw = body.anti_hotlink as Record<string, unknown>;
    const domains = Array.isArray(raw.domains)
      ? raw.domains.map((d) => String(d).trim().toLowerCase()).filter(Boolean).slice(0, 50)
      : [];
    patch.anti_hotlink = JSON.stringify({
      enabled: !!raw.enabled,
      allowEmpty: raw.allowEmpty !== false,
      domains,
    });
  }

  if (body.watermark !== undefined) {
    const raw = body.watermark as Record<string, unknown>;
    const position = POSITIONS.includes(raw.position as WatermarkPosition)
      ? (raw.position as WatermarkPosition)
      : DEFAULT_WATERMARK.position;
    patch.watermark = JSON.stringify({
      enabled: !!raw.enabled,
      type: raw.type === 'image' ? 'image' : 'text',
      text: String(raw.text ?? '').slice(0, 100),
      image: String(raw.image ?? '').slice(0, 300),
      position,
      opacity: Math.min(100, Math.max(0, Number(raw.opacity) || 0)),
      scale: Math.min(40, Math.max(1, Number(raw.scale) || 4)),
      margin: Math.min(200, Math.max(0, Number(raw.margin) || 0)),
      color: /^#[0-9a-fA-F]{6}$/.test(String(raw.color)) ? String(raw.color) : DEFAULT_WATERMARK.color,
    });
  }

  if (body.site_notice !== undefined) {
    const raw = body.site_notice as Record<string, unknown>;
    const level = ['info', 'warn', 'success'].includes(String(raw.level)) ? String(raw.level) : 'info';
    patch.site_notice = JSON.stringify({
      enabled: !!raw.enabled,
      text: String(raw.text ?? '').slice(0, 300),
      level,
      link: String(raw.link ?? '').slice(0, 300),
      linkText: String(raw.linkText ?? '').slice(0, 30),
    });
  }

  if (Object.keys(patch).length === 0) return apiError('没有需要更新的设置', 422);

  await setSettings(patch);

  // 首次开启游客上传时，准备「游客」角色组与访客账号，避免用户开完还不能传
  if (patch.guest_upload === '1') {
    try {
      await prepareGuest();
    } catch (err) {
      console.error('[settings] 初始化游客角色组失败', err);
    }
  }

  logAction({ userId: auth.user.id, action: 'admin.settings', target: Object.keys(patch).join(','), req });

  const map = await getAllSettings();
  return apiOk(redactMail(map));
}

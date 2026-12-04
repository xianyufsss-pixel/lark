import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from './db';
import { auditLogs, roleGroups, users, type RoleGroup, type User } from './db/schema';
import { hashPassword, randomToken, signPayload, verifyPayload } from './crypto';
import { getRoleGroup } from './roles';
import { getSetting, setSettings } from './settings';

/** 内置访客账号的固定邮箱；该账号不能登录、不能改密码 */
export const GUEST_EMAIL = 'guest@lark.local';

export type GuestConfig = {
  enabled: boolean;
  captcha: boolean;
  gallery: boolean;
  groupId: number;
};

export async function getGuestConfig(): Promise<GuestConfig> {
  return {
    enabled: (await getSetting('guest_upload', '0')) === '1',
    captcha: (await getSetting('guest_captcha', '0')) === '1',
    gallery: (await getSetting('guest_gallery', '1')) !== '0',
    groupId: Number(await getSetting('guest_group_id', '0')) || 0,
  };
}

/**
 * 游客使用的角色组。
 * 优先用设置里绑定的组；没绑定时复用任意 allow_guest=1 的组；
 * 都没有则建一个「游客」组，作为开箱即用的默认配额。
 */
export async function ensureGuestGroup(): Promise<RoleGroup> {
  const configured = Number(await getSetting('guest_group_id', '0')) || 0;
  if (configured) {
    const group = await getRoleGroup(configured);
    if (group) return group;
  }

  const [flagged] = await db.select().from(roleGroups).where(eq(roleGroups.allowGuest, 1)).limit(1);
  if (flagged) {
    await setSettings({ guest_group_id: String(flagged.id) });
    return flagged;
  }

  const now = Date.now();
  const [created] = await db
    .insert(roleGroups)
    .values({
      name: '游客',
      isDefault: 0,
      maxCapacity: 1024 * 1024 * 1024,
      maxFileSize: 5 * 1024 * 1024,
      allowedExt: 'jpg,jpeg,png,gif,webp,avif',
      ratePerMin: 10,
      ratePerDay: 50,
      allowGuest: 1,
      retentionDays: 30,
      permissions: JSON.stringify({ allow_public: true, allow_album_password: false, allow_original_download: true }),
      createdAt: now,
    })
    .returning();

  await setSettings({ guest_group_id: String(created.id) });
  return created;
}

/** 只查不建：用于判断访客账号是否已经存在 */
export async function findGuestUser(): Promise<User | null> {
  const [row] = await db.select().from(users).where(eq(users.isGuest, 1)).limit(1);
  return row ?? null;
}

/** 游客上传的归属账号：隔离在 roles 之外，方便统计与后台清理 */
export async function getGuestUser(groupId: number): Promise<User> {
  const [existing] = await db.select().from(users).where(eq(users.isGuest, 1)).limit(1);
  if (existing) {
    if (existing.roleGroupId !== groupId) {
      await db.update(users).set({ roleGroupId: groupId }).where(eq(users.id, existing.id)).run();
      return { ...existing, roleGroupId: groupId };
    }
    return existing;
  }

  // 密码为随机值，且登录接口会拒绝 is_guest 账号，实际无法登录
  const [created] = await db
    .insert(users)
    .values({
      email: GUEST_EMAIL,
      password: hashPassword(randomToken(24)),
      name: '游客',
      roleGroupId: groupId,
      capacityUsed: 0,
      isAdmin: 0,
      isGuest: 1,
      status: 'active',
      createdAt: Date.now(),
    })
    .returning();
  return created;
}

/** 开启游客上传时准备好角色组与访客账号，并回写绑定关系 */
export async function prepareGuest(): Promise<{ group: RoleGroup; user: User }> {
  const group = await ensureGuestGroup();
  const user = await getGuestUser(group.id);
  return { group, user };
}

/* ---------------- 游客上传的每日额度（按 IP 统计） ---------------- */

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export async function guestUploadsToday(ip: string) {
  const [row] = await db
    .select({ c: sql<number>`count(*)` })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.action, 'guest_upload'),
        eq(auditLogs.ip, ip),
        gte(auditLogs.createdAt, startOfToday()),
      ),
    );
  return Number(row?.c ?? 0);
}

/* ---------------- 算术验证码：无状态签名，不依赖 Cookie ---------------- */

const CHALLENGE_TTL = 10 * 60_000;

/** 一次出题允许提交的图片数：够一次批量上传，又不至于让人无限刷 */
const CHALLENGE_USES = 5;

type ChallengePayload = { a: number; n: string };

/** 一次性使用的挑战，防止同一张题被反复提交 */
const used = new Map<string, { exp: number; count: number }>();

function sweep() {
  const now = Date.now();
  for (const [nonce, rec] of used) if (rec.exp < now) used.delete(nonce);
}

export function issueChallenge(): { question: string; ticket: string } {
  const a = 2 + Math.floor(Math.random() * 8);
  const b = 1 + Math.floor(Math.random() * 8);
  const plus = Math.random() < 0.5;
  const answer = plus ? a + b : a * b;
  const nonce = randomToken(8);
  return {
    question: plus ? `${a} + ${b} = ?` : `${a} × ${b} = ?`,
    ticket: signPayload<ChallengePayload>({ a: answer, n: nonce }, CHALLENGE_TTL),
  };
}

export function verifyChallenge(ticket: unknown, answer: unknown): boolean {
  if (typeof ticket !== 'string' || !ticket) return false;
  const payload = verifyPayload<ChallengePayload>(ticket);
  if (!payload) return false;

  sweep();
  const record = used.get(payload.n);
  if (record && record.count >= CHALLENGE_USES) return false;

  const value = Number(String(answer ?? '').trim());
  if (!Number.isFinite(value) || value !== payload.a) return false;

  used.set(payload.n, { exp: payload.exp, count: (record?.count ?? 0) + 1 });
  return true;
}

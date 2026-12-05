import { db } from './db';
import { roleGroups, users } from './db/schema';

/**
 * 分组绑定域名：链接生成时按图片所属用户的角色组替换域名。
 * 表小、变化少，用 15s TTL 缓存同步读取。
 */
type Cache = {
  at: number;
  userGroup: Map<number, number>;
  domainByGroup: Map<number, string>;
};

let cache: Cache | null = null;
const TTL = 15_000;

function refresh(): Cache {
  const userRows = db.select({ id: users.id, groupId: users.roleGroupId }).from(users).all();
  const groupRows = db
    .select({ id: roleGroups.id, domain: roleGroups.bindDomain })
    .from(roleGroups)
    .all();
  const next: Cache = {
    at: Date.now(),
    userGroup: new Map(userRows.map((r) => [r.id, r.groupId])),
    domainByGroup: new Map(
      groupRows.filter((g) => g.domain).map((g) => [g.id, g.domain.replace(/^https?:\/\//, '').replace(/\/+$/, '')]),
    ),
  };
  cache = next;
  return next;
}

function get(): Cache {
  if (!cache || Date.now() - cache.at > TTL) return refresh();
  return cache;
}

export function invalidateGroupDomainCache() {
  cache = null;
}

/** 返回图片所属角色组绑定的域名（无则 null） */
export function groupDomainForUser(userId: number): string | null {
  const c = get();
  const groupId = c.userGroup.get(userId);
  if (!groupId) return null;
  return c.domainByGroup.get(groupId) ?? null;
}

/** 若组绑定了域名，把链接 origin 替换为绑定域名 */
export function applyGroupDomain(userId: number, raw: string): string {
  const domain = groupDomainForUser(userId);
  if (!domain) return raw;
  if (raw.includes('://')) {
    try {
      const u = new URL(raw);
      return `https://${domain}${u.pathname}${u.search}`;
    } catch {
      return raw;
    }
  }
  return `https://${domain}${raw}`;
}

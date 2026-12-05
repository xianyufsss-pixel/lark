import { db } from './db';
import { ipBlocks } from './db/schema';

/** IP 黑名单校验：支持精确 IP 与 IPv4 CIDR 网段 */
function ipToInt(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((nums[0] << 24) | (nums[1] << 16) | (nums[2] << 8) | nums[3]) >>> 0;
}

function matchRule(ip: string, ruleRaw: string): boolean {
  const rule = ruleRaw.trim();
  if (!rule) return false;
  if (rule.includes('/')) {
    const [base, bitsRaw] = rule.split('/');
    const baseInt = ipToInt(base);
    const bits = Number(bitsRaw);
    const ipInt = ipToInt(ip);
    if (baseInt === null || ipInt === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (ipInt & mask) === (baseInt & mask);
  }
  return ip === rule;
}

let cached: { at: number; rules: string[] } | null = null;
const TTL = 10_000;

export function isIpBlocked(ip: string): boolean {
  if (!ip) return false;
  if (!cached || Date.now() - cached.at > TTL) {
    const rows = db.select({ ip: ipBlocks.ip }).from(ipBlocks).all();
    cached = { at: Date.now(), rules: rows.map((r) => r.ip) };
  }
  return cached.rules.some((rule) => matchRule(ip, rule));
}

export function clearIpBlockCache() {
  cached = null;
}

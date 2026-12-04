/**
 * 进程内滑动窗口限流。
 * 单机部署够用；多实例部署时应换成 Redis（接口不变）。
 */
const buckets = new Map<string, number[]>();

let lastSweep = Date.now();

export function hit(key: string, limitPerMin: number): { ok: boolean; retryAfter: number } {
  if (!limitPerMin || limitPerMin <= 0) return { ok: true, retryAfter: 0 };

  const now = Date.now();
  const windowStart = now - 60_000;

  if (now - lastSweep > 300_000) {
    for (const [k, arr] of buckets) {
      const kept = arr.filter((t) => t > windowStart);
      if (kept.length === 0) buckets.delete(k);
      else buckets.set(k, kept);
    }
    lastSweep = now;
  }

  const arr = (buckets.get(key) ?? []).filter((t) => t > windowStart);
  if (arr.length >= limitPerMin) {
    const retryAfter = Math.max(1, Math.ceil((arr[0] + 60_000 - now) / 1000));
    buckets.set(key, arr);
    return { ok: false, retryAfter };
  }
  arr.push(now);
  buckets.set(key, arr);
  return { ok: true, retryAfter: 0 };
}

/* ---------------- 并发槽：同一账号同时进行的上传数 ---------------- */

const inflight = new Map<string, number>();

export function acquireSlot(key: string, limit: number) {
  if (!limit || limit <= 0) return { ok: true, release: () => {} };

  const current = inflight.get(key) ?? 0;
  if (current >= limit) return { ok: false, release: () => {} };

  inflight.set(key, current + 1);
  let released = false;
  return {
    ok: true,
    release: () => {
      if (released) return;
      released = true;
      const next = (inflight.get(key) ?? 1) - 1;
      if (next <= 0) inflight.delete(key);
      else inflight.set(key, next);
    },
  };
}

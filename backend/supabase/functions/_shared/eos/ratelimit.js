// Giới hạn tốc độ.
//  • Theo người dùng: eos.api_rate_hit trong DB — nhất quán giữa mọi isolate (nguồn sự thật).
//  • Theo IP: bộ đếm trong bộ nhớ của MỘT isolate — chỉ là nỗ lực tốt nhất, KHÔNG phải giới hạn toàn cục.
import { ApiError } from './errors.js';

export const DEFAULT_LIMITS = {
  sync: [60, 60], read: [300, 60], write: [60, 60], device: [10, 3600], export: [600, 3600], privacy: [5, 3600],
};

export function limitsFromEnv(get) {
  const out = {};
  for (const [scope, [limit, win]] of Object.entries(DEFAULT_LIMITS)) {
    const l = Number(get(`EOS_RATE_${scope.toUpperCase()}_LIMIT`));
    const w = Number(get(`EOS_RATE_${scope.toUpperCase()}_WINDOW`));
    out[scope] = [Number.isInteger(l) && l > 0 ? l : limit, Number.isInteger(w) && w > 0 ? w : win];
  }
  return out;
}

export async function dbRateLimit(db, claims, scope, limits) {
  const [limit, windowSec] = limits[scope] || DEFAULT_LIMITS.read;
  const r = await db.withUser(claims, async (q) => (await q('select eos.api_rate_hit($1, $2, $3) as r', [scope, limit, windowSec])).rows[0].r,
    { timeoutMs: 5000 });
  if (!r.allowed) {
    const after = Math.max(1, Number(r.retryAfterSeconds) || windowSec);
    throw new ApiError(429, 'rate_limited', { retry: 'backoff', headers: { 'Retry-After': String(after) }, extra: { scope } });
  }
  return r;
}

export function createIpLimiter({ limit = 600, windowMs = 60_000, maxEntries = 10_000, now = Date.now } = {}) {
  const buckets = new Map();
  return function hit(ip) {
    if (!ip) return;
    const t = now();
    let b = buckets.get(ip);
    if (!b || t - b.start >= windowMs) {
      if (!b && buckets.size >= maxEntries) buckets.delete(buckets.keys().next().value);
      b = { start: t, hits: 0 };
      buckets.set(ip, b);
    }
    b.hits += 1;
    if (b.hits > limit) {
      const after = Math.max(1, Math.ceil((b.start + windowMs - t) / 1000));
      throw new ApiError(429, 'rate_limited', { retry: 'backoff', headers: { 'Retry-After': String(after) }, extra: { scope: 'ip' } });
    }
  };
}

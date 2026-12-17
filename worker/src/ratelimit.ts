import type { Env, RateLimiter } from './env';

/**
 * Basic per-device rate limiting.
 *
 * The app sends a random X-Device-Id. We limit per device id AND, more
 * loosely, per IP address, so changing the device id doesn't get around it.
 * On Cloudflare the built-in Rate Limiting bindings are used (see
 * wrangler.toml). If they're missing (e.g. other hosts), a simple in-memory
 * fixed window per worker instance is used instead: weaker, but better than
 * nothing.
 */
export const DEVICE_LIMIT = { limit: 20, periodSec: 60 };
export const IP_LIMIT = { limit: 60, periodSec: 60 };

class MemoryLimiter implements RateLimiter {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(private max: number, private periodMs: number) {}
  async limit({ key }: { key: string }) {
    const now = Date.now();
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k);
    const cur = this.hits.get(key);
    if (!cur || cur.reset < now) {
      this.hits.set(key, { count: 1, reset: now + this.periodMs });
      return { success: true };
    }
    cur.count++;
    return { success: cur.count <= this.max };
  }
}

const memDevice = new MemoryLimiter(DEVICE_LIMIT.limit, DEVICE_LIMIT.periodSec * 1000);
const memIp = new MemoryLimiter(IP_LIMIT.limit, IP_LIMIT.periodSec * 1000);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function allowRequest(req: Request, env: Env): Promise<boolean> {
  const rawId = req.headers.get('X-Device-Id') ?? '';
  const ip = req.headers.get('CF-Connecting-IP') ?? req.headers.get('X-Forwarded-For')?.split(',')[0].trim() ?? 'unknown';
  // Requests without a proper device id share one bucket per IP.
  const device = UUID.test(rawId) ? rawId.toLowerCase() : `anon:${ip}`;
  const [d, i] = await Promise.all([
    (env.DEVICE_LIMITER ?? memDevice).limit({ key: `d:${device}` }),
    (env.IP_LIMITER ?? memIp).limit({ key: `ip:${ip}` }),
  ]);
  return d.success && i.success;
}

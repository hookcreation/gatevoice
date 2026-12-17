export interface RateLimiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  /** Static files of the built app (dist/). */
  ASSETS: Fetcher;
  /** Secrets (wrangler secret put …, or worker/.dev.vars locally). */
  ANTHROPIC_API_KEY?: string;
  AZURE_SPEECH_KEY?: string;
  /** Plain vars (wrangler.toml [vars]). */
  AZURE_SPEECH_REGION?: string;
  CLAUDE_MODEL?: string;
  ALLOWED_ORIGINS?: string;
  /** Cloudflare rate-limiting bindings (wrangler.toml). Optional: an in-memory limiter is used if missing. */
  DEVICE_LIMITER?: RateLimiter;
  IP_LIMITER?: RateLimiter;
}

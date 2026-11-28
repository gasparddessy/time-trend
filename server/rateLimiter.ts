import { createClient } from "@supabase/supabase-js";
import type { SupabaseServerConfig } from "./supabaseTrends.js";

export type RateLimitReason = "ok" | "ip_minute" | "ip_day" | "global_day";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  reason?: RateLimitReason;
  errorMessage?: string;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 5, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const recent = prev.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + this.windowMs - now) / 1000)
      );
      this.buckets.set(key, recent);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
        reason: "ip_minute",
        errorMessage: `Too many requests — try again in ${retryAfterSeconds}s.`,
      };
    }

    recent.push(now);
    this.buckets.set(key, recent);

    // Opportunistic cleanup to keep memory bounded
    if (this.buckets.size > 500) {
      for (const [k, list] of this.buckets) {
        if (list.length === 0 || list[list.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
      reason: "ok",
    };
  }
}

export const defaultResearchLimiter = new SlidingWindowRateLimiter(5, 60_000);
const fallbackDayLimiter = new SlidingWindowRateLimiter(30, 86_400_000);
const fallbackGlobalDayLimiter = new SlidingWindowRateLimiter(200, 86_400_000);

export function formatRateLimitMessage(
  reason: RateLimitReason,
  retryAfterSeconds: number,
  perDay: number
): string {
  if (reason === "global_day") {
    return "AI research is resting until tomorrow — explore all existing datasets anytime!";
  }
  if (reason === "ip_day") {
    return `You've reached today's AI research limit (${perDay}/day). Come back tomorrow or explore the library!`;
  }
  return `Too many requests — try again in ${Math.max(1, retryAfterSeconds)}s.`;
}

export interface SharedRateLimitOptions {
  supabase: SupabaseServerConfig;
  ip: string;
  perMinute?: number;
  perDay?: number;
  globalDailyCap?: number;
}

/**
 * Shared serverless rate limiter backed by Supabase Postgres atomic RPC.
 * Enforces per-IP minute (5), per-IP daily (30), and global daily cap (DAILY_AI_CAP, default 200).
 * Falls back gracefully to in-memory limiters when Supabase is unavailable locally.
 */
export async function checkResearchRateLimit(
  opts: SharedRateLimitOptions
): Promise<RateLimitResult> {
  const perMinute = Math.max(1, opts.perMinute ?? 5);
  const perDay = Math.max(1, opts.perDay ?? 30);
  const globalDailyCap = Math.max(1, opts.globalDailyCap ?? 200);
  const cleanIp = (opts.ip || "unknown").trim() || "unknown";

  const url = opts.supabase.url.trim();
  const key = opts.supabase.apiKey.trim();

  if (url && key) {
    try {
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client.rpc("consume_ai_rate_limit", {
        p_ip: cleanIp,
        p_per_min: perMinute,
        p_per_day: perDay,
        p_global_day: globalDailyCap,
      });

      if (!error && Array.isArray(data) && data.length > 0) {
        const row = data[0] as {
          allowed: boolean;
          reason: RateLimitReason;
          retry_after_seconds: number;
          remaining: number;
        };
        const reason: RateLimitReason =
          row.reason === "global_day" ||
          row.reason === "ip_day" ||
          row.reason === "ip_minute"
            ? row.reason
            : "ok";
        return {
          allowed: Boolean(row.allowed),
          remaining: Number(row.remaining) || 0,
          retryAfterSeconds: Number(row.retry_after_seconds) || 0,
          reason,
          errorMessage: row.allowed
            ? undefined
            : formatRateLimitMessage(reason, row.retry_after_seconds, perDay),
        };
      }
    } catch {
      // Fall through to local in-memory limiter if RPC is unreachable
    }
  }

  // Fallback in-memory checks (local dev without Supabase)
  const g = fallbackGlobalDayLimiter.check("global_day");
  if (!g.allowed) {
    return {
      ...g,
      reason: "global_day",
      errorMessage: formatRateLimitMessage("global_day", g.retryAfterSeconds, perDay),
    };
  }
  const d = fallbackDayLimiter.check(`ip_day:${cleanIp}`);
  if (!d.allowed) {
    return {
      ...d,
      reason: "ip_day",
      errorMessage: formatRateLimitMessage("ip_day", d.retryAfterSeconds, perDay),
    };
  }
  const m = defaultResearchLimiter.check(`ip_min:${cleanIp}`);
  if (!m.allowed) {
    return {
      ...m,
      reason: "ip_minute",
      errorMessage: formatRateLimitMessage("ip_minute", m.retryAfterSeconds, perDay),
    };
  }

  return {
    allowed: true,
    remaining: Math.min(m.remaining, d.remaining, g.remaining),
    retryAfterSeconds: 0,
    reason: "ok",
  };
}

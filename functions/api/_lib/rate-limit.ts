import { json } from './session';
import type { D1Database } from './types';

export interface RateLimitResult {
  allowed: boolean;
  retryAfter: number;
}

interface RateLimitRow {
  count: number;
  reset_at: number;
}

export function getClientIp(request: Request): string {
  const ip = request.headers.get('CF-Connecting-IP')?.trim();
  return ip || 'unknown';
}

export function rateLimitResponse(retryAfter: number): Response {
  const seconds = Math.max(1, Math.ceil(retryAfter));
  return json({ error: 'rate_limited' }, 429, {
    'Retry-After': String(seconds),
  });
}

/**
 * Fixed-window rate limiter backed by Cloudflare D1.
 * Atomically increments or resets the counter for `key` and occasionally
 * prunes expired windows.
 */
export async function checkRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowSec: number,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<RateLimitResult> {
  const nextResetAt = nowSec + windowSec;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
       RETURNING count, reset_at`
    )
    .bind(key, nextResetAt, nowSec, nowSec, nextResetAt)
    .first<RateLimitRow>();

  if (Math.random() < 0.02) {
    await db.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').bind(nowSec).run();
  }

  if (!row) {
    return { allowed: true, retryAfter: 0 };
  }

  if (row.count > limit) {
    return {
      allowed: false,
      retryAfter: Math.max(1, row.reset_at - nowSec),
    };
  }

  return { allowed: true, retryAfter: 0 };
}

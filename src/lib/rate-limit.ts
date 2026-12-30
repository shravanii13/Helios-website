import "server-only";
import { db } from "@/lib/db";

/**
 * Fixed-window rate limiting backed by Postgres (DECISIONS.md #8), so it works
 * across serverless instances without another service.
 *
 *   const rl = await rateLimit(`lead:${ipHash}`, { limit: 5, windowSeconds: 600 });
 *   if (!rl.ok) return { error: `Too many attempts. Try again in ${rl.retryAfterSeconds}s.` };
 */
export type RateLimitResult = { ok: boolean; remaining: number; retryAfterSeconds: number };

export async function rateLimit(key: string, { limit, windowSeconds }: { limit: number; windowSeconds: number }): Promise<RateLimitResult> {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
  // Atomic increment: one statement, no read-then-write race.
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "windowStart", "count")
    VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimit"."count" + 1
    RETURNING "count"`;
  const count = Number(rows[0]?.count ?? 1);
  const retryAfterSeconds = Math.ceil((windowStart.getTime() + windowMs - now) / 1000);

  // Opportunistic cleanup of old windows (about 1 call in 50).
  if (Math.random() < 0.02) {
    await db.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(now - 24 * 3600 * 1000) } } }).catch(() => {});
  }
  return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfterSeconds };
}

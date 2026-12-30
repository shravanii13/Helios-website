import "server-only";
import { db } from "@/lib/db";
import type { Quota } from "./provider";

const add = async (key: string, windowMs: number, now: number, amount: number) => {
  const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "windowStart", "count")
    VALUES (${key}, ${windowStart}, ${amount})
    ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimit"."count" + ${amount}
    RETURNING "count"`;
  return Number(rows[0].count);
};

const MINUTE = 60_000;
const DAY = 24 * 3600_000;

/** Books one call and its estimated tokens. null when a limit would be passed (nothing is then booked). */
export async function reserveQuota(provider: string, tokens: number, q: Quota, now = Date.now()) {
  const steps = [
    { key: `chat-calls-min:${provider}`, window: MINUTE, amount: 1, limit: q.callsPerMinute },
    { key: `chat-tokens-min:${provider}`, window: MINUTE, amount: tokens, limit: q.tokensPerMinute },
    { key: `chat-calls-day:${provider}`, window: DAY, amount: 1, limit: q.callsPerDay },
    { key: `chat-tokens-day:${provider}`, window: DAY, amount: tokens, limit: q.tokensPerDay },
  ];
  for (const [i, s] of steps.entries()) {
    if ((await add(s.key, s.window, now, s.amount)) <= s.limit) continue;
    for (const undo of steps.slice(0, i + 1)) await add(undo.key, undo.window, now, -undo.amount);
    return null;
  }
  return {
    /** Replace the estimate with what the provider counted. */
    async settle(used: number) {
      for (const s of [steps[1], steps[3]]) await add(s.key, s.window, now, used - tokens);
    },
  };
}

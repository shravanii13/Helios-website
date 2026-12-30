import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { istDateKey } from "@/lib/booking/time";
import { reserveBudget } from "@/lib/chat/budget";
import { db } from "@/lib/db";

/** The daily spend cap. Restores today's row afterwards. */
const HAIKU = "claude-haiku-5-5";
const day = new Date(`${istDateKey(Date.now())}T00:00:00Z`);
let before: Awaited<ReturnType<typeof db.dailySpend.findUnique>>;

beforeAll(async () => {
  before = await db.dailySpend.findUnique({ where: { day } });
  await db.dailySpend.deleteMany({ where: { day } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.dailySpend.deleteMany({ where: { day } });
  if (before) await db.dailySpend.create({ data: before });
});

describe("daily spend cap", () => {
  it("settles to the real cost, then refuses once the cap is reached", async () => {
    vi.stubEnv("CHAT_DAILY_SPEND_CAP_USD", "0.001"); // 1000 micro-dollars
    const first = await reserveBudget(300, HAIKU);
    expect(first).not.toBeNull();
    await first!.settle(4000, 1200); // 500 + 600 micro-dollars
    expect((await db.dailySpend.findUniqueOrThrow({ where: { day } })).usdMicros).toBe(1100);
    expect(await reserveBudget(300, HAIKU)).toBeNull();
    expect((await db.dailySpend.findUniqueOrThrow({ where: { day } })).usdMicros).toBe(1100);
  });

  it("a zero cap switches the assistant off", async () => {
    await db.dailySpend.deleteMany({ where: { day } });
    vi.stubEnv("CHAT_DAILY_SPEND_CAP_USD", "0");
    expect(await reserveBudget(300, HAIKU)).toBeNull();
  });
});

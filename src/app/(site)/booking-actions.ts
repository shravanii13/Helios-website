"use server";

import { z } from "zod";
import { booking as engine } from "@/lib/booking";
import { resolveSlotQuery, slotQuery } from "@/lib/booking/slot-query";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";

const holdInput = slotQuery.extend({ start: z.iso.datetime(), release: z.string().uuid().nullish() });

export type HoldResult = { ok: true; holdToken: string; expiresAt: string; minutes: number } | { ok: false; error: string };

/** Hold the chosen slot for HOLD_MINUTES (releasing the customer's previous hold, if any). */
export async function holdSlotAction(input: z.input<typeof holdInput>): Promise<HoldResult> {
  const p = holdInput.safeParse(input);
  if (!p.success) return { ok: false, error: "That slot couldn't be read. Please pick again." };
  const rl = await rateLimit(`hold:${await clientIpHash()}`, { limit: 40, windowSeconds: 600 });
  if (!rl.ok) return { ok: false, error: "Too many attempts. Please wait a few minutes." };
  if (p.data.release) await engine.release(p.data.release);

  const q = await resolveSlotQuery(p.data);
  if (!q) return { ok: false, error: "This booking link is no longer valid." };
  const r = await engine.hold({ locationId: q.locationId, kind: q.resourceKind, start: new Date(p.data.start), durationMinutes: q.minutes });
  if (!r.ok) return { ok: false, error: r.reason === "full" ? "Someone just took that slot. Please choose another." : "That time isn't available. Please choose another." };
  return { ok: true, holdToken: r.holdToken, expiresAt: r.expiresAt.toISOString(), minutes: q.minutes };
}

export async function releaseHoldAction(holdToken: string) {
  if (z.string().uuid().safeParse(holdToken).success) await engine.release(holdToken);
}


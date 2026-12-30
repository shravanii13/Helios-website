"use server";

import { z } from "zod";
import { booking as engine } from "@/lib/booking";
import { bookingFromToken, emailBooking, manageUrl } from "@/lib/booking/service";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";

export type ManageResult = { ok: true; url: string } | { ok: false; error: string };

const CHANGEABLE = ["BOOKED"];

/** Move a booking to a new slot. The old manage link stops working; a new one is emailed. */
export async function rescheduleBooking(token: string, input: { start: string; holdToken: string | null }): Promise<ManageResult> {
  const rl = await rateLimit(`manage:${await clientIpHash()}`, { limit: 20, windowSeconds: 600 });
  if (!rl.ok) return { ok: false, error: "Too many changes. Please wait a few minutes." };
  const b = await bookingFromToken(token);
  if (!b) return { ok: false, error: "This link has expired or was replaced by a newer one. Use the link in your latest email." };
  if (!CHANGEABLE.includes(b.status)) return { ok: false, error: "This booking can no longer be changed online. Please contact us." };
  const p = z.object({ start: z.iso.datetime(), holdToken: z.string().uuid().nullable() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Choose a new date and time." };

  const minutes = Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000);
  const r = await engine.reschedule({ bookingId: b.id, start: new Date(p.data.start), durationMinutes: minutes, releaseHoldToken: p.data.holdToken });
  if (!r.ok) return { ok: false, error: r.reason === "full" ? "That slot was just taken. Please choose another." : "That time isn't available. Please choose another." };
  await db.bookingEvent.create({ data: { bookingId: b.id, status: "BOOKED", note: "Rescheduled by customer" } });
  await emailBooking(b.id, "rescheduled");
  const fresh = await db.booking.findUniqueOrThrow({ where: { id: b.id }, select: { id: true, manageVersion: true, startsAt: true } });
  return { ok: true, url: `${new URL(manageUrl(fresh)).pathname}?moved=1` };
}

/** Cancel a booking and free its seat. */
export async function cancelBooking(token: string): Promise<ManageResult> {
  const rl = await rateLimit(`manage:${await clientIpHash()}`, { limit: 20, windowSeconds: 600 });
  if (!rl.ok) return { ok: false, error: "Too many changes. Please wait a few minutes." };
  const b = await bookingFromToken(token);
  if (!b) return { ok: false, error: "This link has expired or was replaced by a newer one. Use the link in your latest email." };
  if (!CHANGEABLE.includes(b.status)) return { ok: false, error: "This booking can no longer be cancelled online. Please contact us." };
  await engine.cancel(b.id);
  await db.bookingEvent.create({ data: { bookingId: b.id, status: "CANCELLED", note: "Cancelled by customer" } });
  if (b.claim) await db.warrantyClaim.update({ where: { id: b.claim.id }, data: { status: "APPROVED", events: { create: { status: "APPROVED", note: "Warranty service slot cancelled by customer" } } } });
  await emailBooking(b.id, "cancelled");
  const fresh = await db.booking.findUniqueOrThrow({ where: { id: b.id }, select: { id: true, manageVersion: true, startsAt: true } });
  return { ok: true, url: `${new URL(manageUrl(fresh)).pathname}?cancelled=1` };
}

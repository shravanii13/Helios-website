import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { verifyLink } from "@/lib/links";
import { booking as engine } from "./index";
import { durationFor, RESOURCE_FOR, type BookingKind } from "./service";

/** Query shared by the slot routes and the hold action: what is being booked, where, and for how long. */
export const slotQuery = z.object({
  kind: z.enum(["TEST_RIDE", "SERVICE", "WARRANTY"]),
  location: z.string().min(1).max(40),
  services: z.string().max(400).optional(), // comma-separated service type slugs (SERVICE)
  booking: z.string().max(600).optional(), // manage token when rescheduling: reuse that booking's length
});
export type SlotQuery = z.infer<typeof slotQuery>;

export async function resolveSlotQuery(q: SlotQuery) {
  const kind = q.kind as BookingKind;
  if (q.booking) {
    const p = verifyLink(q.booking, "booking");
    const b = p && (await db.booking.findUnique({ where: { id: p.i }, select: { startsAt: true, endsAt: true, manageVersion: true, locationId: true } }));
    if (!b || b.manageVersion !== p!.v || b.locationId !== q.location) return null;
    return { kind, resourceKind: RESOURCE_FOR[kind], locationId: q.location, minutes: Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000) };
  }
  const minutes = await durationFor(kind, { locationId: q.location, serviceTypeSlugs: q.services?.split(",").filter(Boolean) });
  return { kind, resourceKind: RESOURCE_FOR[kind], locationId: q.location, minutes };
}

export async function daysFor(q: SlotQuery) {
  const r = await resolveSlotQuery(q);
  return r ? engine.bookableDays({ locationId: r.locationId, kind: r.resourceKind, durationMinutes: r.minutes }) : [];
}

export async function slotsFor(q: SlotQuery, dateISO: string) {
  const r = await resolveSlotQuery(q);
  if (!r) return null;
  const a = await engine.availability({ locationId: r.locationId, kind: r.resourceKind, dateISO, durationMinutes: r.minutes });
  return a && { minutes: r.minutes, slots: a.slots };
}

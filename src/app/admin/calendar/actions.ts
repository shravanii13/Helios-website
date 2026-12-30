"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { ActionError, runStaff, str } from "@/lib/admin/action";
import { serviceSchema } from "@/lib/catalogue/schema";
import { db } from "@/lib/db";

const locationSchema = serviceSchema.shape.locations.element;
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** "09:30-13:00, 14:00-17:30" → [["09:30","13:00"],["14:00","17:30"]]; empty = closed. */
const windows = (s: string) =>
  s
    .split(",")
    .map((w) => w.trim())
    .filter(Boolean)
    .map((w) => w.split(/\s*[-–]\s*/));

export async function saveLocation(_prev: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  return runStaff(fd, "/admin/calendar", async () => {
    const loc = await db.location.findUnique({ where: { id: str(fd, "id") }, include: { resources: true, blackouts: true } });
    if (!loc) throw new ActionError("That location doesn't exist.");
    // Same rules as data/service.json.
    const d = locationSchema.parse({
      slug: loc.slug,
      name: str(fd, "name"),
      address: str(fd, "address"),
      mapUrl: str(fd, "mapUrl") || null,
      timezone: "Asia/Kolkata",
      hours: Object.fromEntries(DAYS.map((day) => [day, windows(str(fd, `hours_${day}`))])),
      slotMinutes: Number(str(fd, "slotMinutes")),
      minNoticeHours: Number(str(fd, "minNoticeHours") || NaN),
      maxAdvanceDays: Number(str(fd, "maxAdvanceDays") || NaN),
      resources: loc.resources.map((r) => ({ kind: r.kind, name: r.name, capacity: Number(str(fd, `capacity_${r.kind}`) || NaN) })),
      blackouts: [],
    });
    const testRideMinutes = z.coerce.number().int().min(5).max(240).parse(str(fd, "testRideMinutes"));

    await db.$transaction([
      db.location.update({
        where: { id: loc.id },
        data: { name: d.name, address: d.address, mapUrl: d.mapUrl, hours: d.hours, slotMinutes: d.slotMinutes, minNoticeHours: d.minNoticeHours, maxAdvanceDays: d.maxAdvanceDays, testRideMinutes, rideMinutesConfirmed: fd.get("rideMinutesConfirmed") === "on" },
      }),
      ...d.resources.map((r) => db.resource.update({ where: { locationId_kind: { locationId: loc.id, kind: r.kind } }, data: { capacity: r.capacity } })),
    ]);
    updateTag("catalogue");
    const before = { hours: loc.hours, slotMinutes: loc.slotMinutes, capacity: Object.fromEntries(loc.resources.map((r) => [r.kind, r.capacity])) };
    const after = { hours: d.hours, slotMinutes: d.slotMinutes, capacity: Object.fromEntries(d.resources.map((r) => [r.kind, r.capacity])) };
    return { action: "location.update", entity: "Location", entityId: loc.id, diff: { before: before as object, after }, message: `${d.name} saved. Existing bookings are not moved.` };
  }, { stay: true });
}

export async function addBlackout(fd: FormData) {
  await runStaff(fd, "/admin/calendar", async () => {
    const locationId = str(fd, "locationId");
    if (!(await db.location.count({ where: { id: locationId } }))) throw new ActionError("That location doesn't exist.");
    const b = locationSchema.shape.blackouts.element.parse({
      startsOn: str(fd, "startsOn"),
      endsOn: str(fd, "endsOn") || str(fd, "startsOn"),
      resourceKind: str(fd, "resourceKind") || null,
      reason: str(fd, "reason"),
    });
    const starts = new Date(`${b.startsOn}T00:00:00Z`);
    const ends = new Date(`${b.endsOn}T00:00:00Z`);
    const row = await db.blackout.create({ data: { locationId, startsOn: starts, endsOn: ends, resourceKind: b.resourceKind, reason: b.reason } });
    // Tell staff about bookings already inside the closed days; they aren't cancelled automatically.
    const affected = await db.booking.count({
      where: { locationId, status: "BOOKED", startsAt: { gte: new Date(starts.getTime() - 5.5 * 3_600_000), lt: new Date(ends.getTime() + 18.5 * 3_600_000) }, ...(b.resourceKind ? { resource: { kind: b.resourceKind } } : {}) },
    });
    return { action: "blackout.add", entity: "Blackout", entityId: row.id, diff: b, message: affected ? `Closed dates added. ${affected} existing booking(s) fall inside them: contact or cancel them from Jobs.` : "Closed dates added." };
  });
}

export async function removeBlackout(fd: FormData) {
  await runStaff(fd, "/admin/calendar", async () => {
    const id = str(fd, "id");
    const res = await db.blackout.deleteMany({ where: { id } });
    if (!res.count) throw new ActionError("Already removed.");
    return { action: "blackout.remove", entity: "Blackout", entityId: id, message: "Closed dates removed." };
  });
}

"use server";

import { ActionError, runStaff, str } from "@/lib/admin/action";
import { nextJobStep } from "@/lib/admin/flows";
import { booking as engine } from "@/lib/booking";
import { advanceBookingStatus, emailBooking } from "@/lib/booking/service";
import { db } from "@/lib/db";

async function load(fd: FormData) {
  const b = await db.booking.findUnique({ where: { id: str(fd, "id") } });
  if (!b) throw new ActionError("That booking doesn't exist.");
  return b;
}

export async function advanceJob(fd: FormData) {
  await runStaff(fd, "/admin/jobs", async (user) => {
    const b = await load(fd);
    const next = nextJobStep(b.kind, b.status);
    // The form says which step it expects, so a double click can't skip one.
    if (!next || str(fd, "to") !== next) throw new ActionError("That step is no longer available. Reload the page.");
    await advanceBookingStatus(b.id, next, user.id, str(fd, "note") || undefined);
    return { action: "booking.status", entity: "Booking", entityId: b.id, diff: { from: b.status, to: next }, message: `${b.ref}: ${next.replace("_", " ").toLowerCase()}. Customer emailed.` };
  });
}

export async function markNoShow(fd: FormData) {
  await runStaff(fd, "/admin/jobs", async (user) => {
    const b = await load(fd);
    if (b.status !== "BOOKED") throw new ActionError("Only a booking that hasn't been checked in can be marked as missed.");
    if (b.startsAt > new Date()) throw new ActionError("The appointment hasn't started yet.");
    await advanceBookingStatus(b.id, "NO_SHOW", user.id);
    return { action: "booking.no-show", entity: "Booking", entityId: b.id, message: `${b.ref} marked as missed.` };
  });
}

export async function cancelJob(fd: FormData) {
  await runStaff(fd, "/admin/jobs", async (user) => {
    const b = await load(fd);
    const reason = str(fd, "reason");
    if (b.status !== "BOOKED") throw new ActionError("Only a booking that hasn't been checked in can be cancelled.");
    if (reason.length < 3) throw new ActionError("Give a reason for the cancellation.");
    await engine.cancel(b.id);
    await db.bookingEvent.create({ data: { bookingId: b.id, status: "CANCELLED", note: reason, actorId: user.id } });
    if (b.claimId) await db.warrantyClaim.update({ where: { id: b.claimId }, data: { status: "APPROVED", events: { create: { status: "APPROVED", note: "Warranty service slot cancelled by the workshop", actorId: user.id } } } });
    await emailBooking(b.id, "cancelled");
    return { action: "booking.cancel", entity: "Booking", entityId: b.id, diff: { reason }, message: `${b.ref} cancelled. Customer emailed.` };
  });
}

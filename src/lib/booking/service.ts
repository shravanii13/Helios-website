import "server-only";
import { randomBytes } from "node:crypto";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import * as T from "@/lib/email/templates";
import { signLink, siteUrl, verifyLink } from "@/lib/links";
import type { BookingForEmail } from "@/lib/email/templates";
import type { ResourceKind } from "./engine";
import { formatIST } from "./time";

/**
 * Booking glue shared by test rides, service and warranty work: durations
 * (always computed on the server), references, signed manage links and emails.
 */

export type BookingKind = "TEST_RIDE" | "SERVICE" | "WARRANTY";
export const RESOURCE_FOR: Record<BookingKind, ResourceKind> = { TEST_RIDE: "TEST_RIDE", SERVICE: "SERVICE_BAY", WARRANTY: "SERVICE_BAY" };
const PREFIX: Record<BookingKind, string> = { TEST_RIDE: "TR", SERVICE: "SV", WARRANTY: "WS" };
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

export function makeRef(prefix: string) {
  const bytes = randomBytes(6);
  return `${prefix}-${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("")}`;
}
export const bookingRef = (kind: BookingKind) => makeRef(PREFIX[kind]);

/** Minutes a booking needs. Never taken from the browser. */
export async function durationFor(kind: BookingKind, opts: { locationId: string; serviceTypeSlugs?: string[] }) {
  if (kind === "TEST_RIDE") {
    const loc = await db.location.findUnique({ where: { id: opts.locationId }, select: { testRideMinutes: true } });
    return loc?.testRideMinutes ?? 30;
  }
  if (kind === "WARRANTY") {
    const st = await db.serviceType.findUnique({ where: { slug: "warranty-repair" }, select: { durationMinutes: true } });
    return st?.durationMinutes ?? 120;
  }
  const types = await db.serviceType.findMany({ where: { slug: { in: opts.serviceTypeSlugs ?? [] }, active: true }, select: { durationMinutes: true } });
  return Math.max(30, types.reduce((n, t) => n + t.durationMinutes, 0));
}

/** Manage links stay valid until two days after the appointment. */
export function manageUrl(b: { id: string; manageVersion: number; startsAt: Date }) {
  const exp = new Date(Math.max(b.startsAt.getTime() + 2 * 86_400_000, Date.now() + 86_400_000));
  return siteUrl(`/booking/${signLink(b.id, "booking", b.manageVersion, exp)}`);
}

/** Booking from a manage token, only if the token's version is the current one. */
export async function bookingFromToken(token: string) {
  const p = verifyLink(decodeURIComponent(token), "booking");
  if (!p) return null;
  const b = await db.booking.findUnique({
    where: { id: p.i },
    include: {
      location: true,
      resource: true,
      variant: { select: { name: true, slug: true } },
      serviceTypes: { include: { serviceType: true } },
      events: { orderBy: { createdAt: "asc" } },
      claim: { select: { ref: true, accessVersion: true, id: true } },
    },
  });
  return b && b.manageVersion === p.v ? b : null;
}

async function forEmail(bookingId: string): Promise<{ b: BookingForEmail; email: string; manage: string } | null> {
  const r = await db.booking.findUnique({
    where: { id: bookingId },
    include: { location: true, variant: { select: { name: true } }, serviceTypes: { include: { serviceType: true } } },
  });
  if (!r) return null;
  const types = r.serviceTypes.map((s) => s.serviceType);
  return {
    email: r.email,
    manage: manageUrl(r),
    b: {
      ref: r.ref,
      kind: r.kind,
      status: r.status,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      name: r.name,
      manageVersion: r.manageVersion,
      location: { name: r.location.name, address: r.location.address },
      variantName: r.variant?.name,
      serviceNames: types.map((t) => t.name),
      estimate: r.kind === "SERVICE" ? { durationMinutes: types.reduce((n, t) => n + t.durationMinutes, 0), pricePaise: types.some((t) => t.pricePaise === null) ? null : types.reduce((n, t) => n + (t.pricePaise ?? 0), 0) } : null,
    },
  };
}

export type BookingEmail = "confirmed" | "rescheduled" | "cancelled" | "reminder" | "status";

/** Email the customer about a booking (and the team inbox for new ones). */
export async function emailBooking(bookingId: string, which: BookingEmail) {
  const x = await forEmail(bookingId);
  if (!x) return;
  const t =
    which === "confirmed" ? T.bookingConfirmed(x.b, x.manage)
    : which === "rescheduled" ? T.bookingRescheduled(x.b, x.manage)
    : which === "cancelled" ? T.bookingCancelled(x.b, x.manage)
    : which === "reminder" ? T.bookingReminder(x.b, x.manage)
    : T.bookingStatusChanged(x.b, x.manage);
  await sendEmail({ template: `booking.${which}`, to: x.email, related: { type: "Booking", id: bookingId }, ...t });

  if (which === "confirmed" || which === "cancelled" || which === "rescheduled") {
    const notice = T.staffNotice(`Booking ${which}: ${x.b.ref}`, [
      ["Type", x.b.kind.replace("_", " ").toLowerCase()],
      ["When", `${formatIST(x.b.startsAt, "EEE d MMM yyyy, h:mm a")} IST`],
      ["Customer", x.b.name],
      ["Where", x.b.location.name],
    ]);
    await sendEmail({ template: `staff.booking.${which}`, to: site.email, related: { type: "Booking", id: bookingId }, ...notice });
  }
}

/** Staff workflow for service / warranty jobs (PROMPT.md §4.5). Each step emails the customer. */
export const SERVICE_FLOW = ["BOOKED", "CHECKED_IN", "IN_SERVICE", "READY", "COMPLETED"] as const;

export async function advanceBookingStatus(bookingId: string, status: (typeof SERVICE_FLOW)[number] | "NO_SHOW", actorId: string | null, note?: string) {
  const b = await db.booking.update({ where: { id: bookingId }, data: { status, events: { create: { status, note, actorId } } } });
  if (status === "COMPLETED" || status === "NO_SHOW") await db.slotReservation.deleteMany({ where: { bookingId, unitStart: { gt: new Date() } } });
  await emailBooking(bookingId, "status");
  return b;
}

/** Customers can reschedule or cancel online until the appointment starts. */
export function isChangeable(b: { status: string; startsAt: Date }, now = new Date()) {
  return b.status === "BOOKED" && b.startsAt.getTime() > now.getTime();
}

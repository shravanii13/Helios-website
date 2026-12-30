"use server";

import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { booking as engine } from "@/lib/booking";
import { bookingRef, durationFor, emailBooking, manageUrl } from "@/lib/booking/service";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { consentField, emailField, fieldErrors, honeypotField, nameField, phoneField } from "@/lib/validation";

export type BookFormState = { status: "idle" } | { status: "ok"; url: string } | { status: "error"; message: string; errors?: Record<string, string> };

const ticked = (msg: string) => z.literal("on", { error: msg });

const schema = z.object({
  variant: z.string().min(1, "Choose a variant.").max(60),
  location: z.string().min(1, "Choose a location.").max(40),
  start: z.iso.datetime({ error: "Choose a date and time." }),
  holdToken: z.string().uuid().or(z.literal("")).optional(),
  name: nameField,
  phone: phoneField,
  email: emailField,
  experience: z.enum(["first", "some", "lots"], { error: "Tell us your riding experience." }),
  adult: ticked("Riders must be 18 or over."),
  licence: ticked("A valid driving licence is required. We check it on arrival."),
  consent: consentField,
  website: honeypotField,
});

/** Book a test ride (PROMPT.md §4.4). */
export async function bookTestRide(_prev: BookFormState, formData: FormData): Promise<BookFormState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    if (errors.website) return { status: "error", message: "Something went wrong. Please try again." };
    return { status: "error", message: "Please check the highlighted fields.", errors };
  }
  const d = parsed.data;

  const rl = await rateLimit(`book:${await clientIpHash()}`, { limit: 6, windowSeconds: 600 });
  if (!rl.ok) return { status: "error", message: `Too many bookings from this connection. Please try again later or email ${site.email}.` };

  const variant = await db.variant.findFirst({ where: { slug: d.variant, active: true }, select: { id: true } });
  if (!variant) return { status: "error", message: "That variant isn't available. Please choose another.", errors: { variant: "Choose a variant." } };
  const start = new Date(d.start);
  const minutes = await durationFor("TEST_RIDE", { locationId: d.location });

  try {
    const r = await engine.confirm({
      holdToken: d.holdToken || null,
      locationId: d.location,
      kind: "TEST_RIDE",
      start,
      durationMinutes: minutes,
      create: async (tx, slot) => {
        const b = await tx.booking.create({
          data: {
            ref: bookingRef("TEST_RIDE"),
            kind: "TEST_RIDE",
            locationId: d.location,
            resourceId: slot.resourceId,
            seat: slot.seat,
            startsAt: start,
            endsAt: new Date(start.getTime() + minutes * 60_000),
            variantId: variant.id,
            name: d.name,
            phone: d.phone,
            email: d.email,
            details: { experience: d.experience, confirmedAdult: true, confirmedLicence: true },
            consentAt: new Date(),
            consentVersion: site.privacyVersion,
            events: { create: { status: "BOOKED" } },
          },
          select: { id: true },
        });
        return b.id;
      },
    });
    if (!r.ok) {
      return {
        status: "error",
        message: r.reason === "full" ? "Sorry, that slot was just taken. Please choose another time." : "That time is no longer available. Please choose another.",
        errors: { start: "Choose another time." },
      };
    }
    await emailBooking(r.bookingId, "confirmed");
    const b = await db.booking.findUniqueOrThrow({ where: { id: r.bookingId }, select: { id: true, manageVersion: true, startsAt: true } });
    return { status: "ok", url: `${new URL(manageUrl(b)).pathname}?new=1` };
  } catch (e) {
    console.error("bookTestRide failed", e);
    return { status: "error", message: `Something went wrong on our side. Please try again, or email ${site.email}.` };
  }
}

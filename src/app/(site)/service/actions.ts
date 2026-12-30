"use server";

import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { booking as engine } from "@/lib/booking";
import { bookingRef, durationFor, emailBooking, manageUrl } from "@/lib/booking/service";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { claimUploads } from "@/lib/storage/uploads";
import { consentField, emailField, fieldErrors, honeypotField, nameField, phoneField } from "@/lib/validation";
import { anyActive, coverFor, normaliseVin, VIN_RE } from "@/lib/warranty";
import type { BookFormState } from "@/app/(site)/test-ride/actions";

/**
 * "May be covered under warranty" hint (PROMPT.md §4.5). Returns only a yes/no:
 * no owner details leave the server.
 */
export async function warrantyHint(vinRaw: string, serviceSlugs: string[]): Promise<boolean> {
  const vin = normaliseVin(vinRaw);
  if (!VIN_RE.test(vin) || !serviceSlugs.length) return false;
  const rl = await rateLimit(`vin-hint:${await clientIpHash()}`, { limit: 30, windowSeconds: 600 });
  if (!rl.ok) return false;
  const [vehicle, eligible, terms] = await Promise.all([
    db.ownedVehicle.findUnique({ where: { vin }, select: { purchaseDate: true } }),
    db.serviceType.count({ where: { slug: { in: serviceSlugs }, warrantyEligible: true, active: true } }),
    db.warrantyTerm.findMany(),
  ]);
  return Boolean(vehicle && eligible > 0 && anyActive(coverFor(vehicle.purchaseDate, terms)));
}

const schema = z
  .object({
    vehicleMode: z.enum(["vin", "bring"]),
    vin: z.string().max(40).optional().default(""),
    variant: z.string().max(60).optional().default(""),
    services: z.string().min(1, "Choose at least one service.").max(400),
    issue: z.string().trim().max(2000, "Keep the description under 2,000 characters.").optional().default(""),
    location: z.string().min(1, "Choose a location.").max(40),
    start: z.iso.datetime({ error: "Choose a date and time." }),
    holdToken: z.string().uuid().or(z.literal("")).optional(),
    name: nameField,
    phone: phoneField,
    email: emailField,
    consent: consentField,
    website: honeypotField,
  })
  .superRefine((d, ctx) => {
    if (d.vehicleMode === "vin" && !VIN_RE.test(normaliseVin(d.vin))) ctx.addIssue({ code: "custom", path: ["vin"], message: "Enter the chassis / VIN number (5–20 letters and digits)." });
    if (d.vehicleMode === "vin" && !d.variant) ctx.addIssue({ code: "custom", path: ["variant"], message: "Choose the variant." });
  });

/** Book a service appointment (PROMPT.md §4.5). */
export async function bookService(_prev: BookFormState, formData: FormData): Promise<BookFormState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    if (errors.website) return { status: "error", message: "Something went wrong. Please try again." };
    return { status: "error", message: "Please check the highlighted fields.", errors };
  }
  const d = parsed.data;
  const rl = await rateLimit(`book:${await clientIpHash()}`, { limit: 6, windowSeconds: 600 });
  if (!rl.ok) return { status: "error", message: `Too many bookings from this connection. Please try again later or email ${site.email}.` };

  const slugs = [...new Set(d.services.split(",").filter(Boolean))];
  const types = await db.serviceType.findMany({ where: { slug: { in: slugs }, active: true }, select: { id: true } });
  if (!types.length || types.length !== slugs.length) return { status: "error", message: "One of the services is no longer offered. Please choose again.", errors: { services: "Choose again." } };
  const variant = d.variant ? await db.variant.findFirst({ where: { slug: d.variant, active: true }, select: { id: true } }) : null;
  const vin = d.vehicleMode === "vin" ? normaliseVin(d.vin) : null;
  const vehicle = vin ? await db.ownedVehicle.findUnique({ where: { vin }, select: { id: true } }) : null;
  const uploads = await claimUploads(formData.getAll("photos").map(String), "SERVICE_PHOTO");
  const minutes = await durationFor("SERVICE", { locationId: d.location, serviceTypeSlugs: slugs });
  const start = new Date(d.start);

  try {
    const r = await engine.confirm({
      holdToken: d.holdToken || null,
      locationId: d.location,
      kind: "SERVICE_BAY",
      start,
      durationMinutes: minutes,
      create: async (tx, slot) => {
        const b = await tx.booking.create({
          data: {
            ref: bookingRef("SERVICE"),
            kind: "SERVICE",
            locationId: d.location,
            resourceId: slot.resourceId,
            seat: slot.seat,
            startsAt: start,
            endsAt: new Date(start.getTime() + minutes * 60_000),
            variantId: variant?.id,
            vin,
            vehicleId: vehicle?.id,
            name: d.name,
            phone: d.phone,
            email: d.email,
            details: { issue: d.issue, bringingVehicleWithoutVin: d.vehicleMode === "bring" },
            consentAt: new Date(),
            consentVersion: site.privacyVersion,
            serviceTypes: { create: types.map((t) => ({ serviceTypeId: t.id })) },
            events: { create: { status: "BOOKED" } },
          },
          select: { id: true },
        });
        if (uploads.length) await tx.upload.updateMany({ where: { id: { in: uploads } }, data: { bookingId: b.id } });
        return b.id;
      },
    });
    if (!r.ok) return { status: "error", message: r.reason === "full" ? "Sorry, that slot was just taken. Please choose another time." : "That time is no longer available. Please choose another.", errors: { start: "Choose another time." } };
    await emailBooking(r.bookingId, "confirmed");
    const b = await db.booking.findUniqueOrThrow({ where: { id: r.bookingId }, select: { id: true, manageVersion: true, startsAt: true } });
    return { status: "ok", url: `${new URL(manageUrl(b)).pathname}?new=1` };
  } catch (e) {
    console.error("bookService failed", e);
    return { status: "error", message: `Something went wrong on our side. Please try again, or email ${site.email}.` };
  }
}

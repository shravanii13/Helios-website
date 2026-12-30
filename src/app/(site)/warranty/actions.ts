"use server";

import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { booking as engine } from "@/lib/booking";
import { bookingRef, durationFor, emailBooking, manageUrl } from "@/lib/booking/service";
import { sendEmail } from "@/lib/email";
import { staffNotice, warrantyRegistered } from "@/lib/email/templates";
import { siteUrl } from "@/lib/links";
import { makeRef } from "@/lib/booking/service";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { claimUploads } from "@/lib/storage/uploads";
import { consentField, emailField, fieldErrors, honeypotField, nameField, phoneField } from "@/lib/validation";
import { coverFor, normaliseVin, VIN_RE } from "@/lib/warranty";
import { claimFromToken, claimUrl, emailClaim } from "@/lib/warranty-claims";

export type WarrantyFormState = { status: "idle" } | { status: "ok"; url?: string; message?: string } | { status: "error"; message: string; errors?: Record<string, string> };

const vinField = z.string().transform(normaliseVin).refine((v) => VIN_RE.test(v), "Enter the chassis / VIN number (5–20 letters and digits).");
const NOT_FOUND = "We couldn't find a registration with that VIN and phone number. Check both, or contact us.";

async function limited(bucket: string, limit: number) {
  const rl = await rateLimit(`${bucket}:${await clientIpHash()}`, { limit, windowSeconds: 600 });
  return rl.ok ? null : ({ status: "error", message: "Too many attempts from this connection. Please wait a few minutes." } as const);
}

// ── Register ─────────────────────────────────────────────────────────────────

const registerSchema = z.object({
  vin: vinField,
  variant: z.string().min(1, "Choose the variant.").max(60),
  purchaseDate: z.iso.date({ error: "Enter the purchase date." }).refine((d) => d <= new Date().toISOString().slice(0, 10) && d >= "2020-01-01", "Enter a real purchase date (not in the future)."),
  name: nameField,
  phone: phoneField,
  email: emailField,
  consent: consentField,
  website: honeypotField,
});

export async function registerWarranty(_prev: WarrantyFormState, formData: FormData): Promise<WarrantyFormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const stop = await limited("warranty-register", 5);
  if (stop) return stop;
  const d = parsed.data;
  const [invoice] = await claimUploads(formData.getAll("invoice").map(String), "INVOICE");
  if (!invoice) return { status: "error", message: "Please upload your invoice (PDF or photo).", errors: { invoice: "Upload the invoice." } };
  const variant = await db.variant.findFirst({ where: { slug: d.variant, active: true }, select: { id: true, name: true } });
  if (!variant) return { status: "error", message: "Choose the variant.", errors: { variant: "Choose the variant." } };
  if (await db.ownedVehicle.findUnique({ where: { vin: d.vin }, select: { id: true } })) {
    // Don't reveal who owns it; just say it's taken.
    return { status: "error", message: `That VIN is already registered. If that's a mistake, email ${site.email}.`, errors: { vin: "Already registered." } };
  }
  const v = await db.ownedVehicle.create({
    data: {
      vin: d.vin,
      variantId: variant.id,
      purchaseDate: new Date(`${d.purchaseDate}T00:00:00Z`),
      ownerName: d.name,
      phone: d.phone,
      email: d.email,
      invoiceUploadId: invoice,
      consentAt: new Date(),
      consentVersion: site.privacyVersion,
    },
  });
  await sendEmail({ template: "warranty.registered", to: d.email, related: { type: "OwnedVehicle", id: v.id }, ...warrantyRegistered({ name: d.name, vin: d.vin, variantName: variant.name, purchaseDate: v.purchaseDate }, siteUrl(`/warranty/status?vin=${encodeURIComponent(d.vin)}`)) });
  await sendEmail({ template: "staff.warranty.registered", to: site.email, related: { type: "OwnedVehicle", id: v.id }, ...staffNotice(`Warranty registered: ${d.vin}`, [["Owner", d.name], ["Variant", variant.name], ["Purchased", d.purchaseDate]]) });
  return { status: "ok", message: `Registered. We've emailed a confirmation to ${d.email}.` };
}

// ── Status ───────────────────────────────────────────────────────────────────

export type StatusResult =
  | { ok: true; vin: string; variant: string; purchaseDate: string; cover: { title: string; expires: string | null; active: boolean; limits: string | null }[] }
  | { ok: false; error: string };

export async function checkWarranty(input: { vin: string; phone: string }): Promise<StatusResult> {
  const p = z.object({ vin: vinField, phone: phoneField }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const stop = await limited("warranty-status", 10);
  if (stop) return { ok: false, error: stop.message };
  const v = await db.ownedVehicle.findUnique({ where: { vin: p.data.vin }, include: { variant: { select: { name: true } } } });
  if (!v || v.phone !== p.data.phone) return { ok: false, error: NOT_FOUND }; // same message either way: no enumeration
  const terms = await db.warrantyTerm.findMany({ orderBy: { component: "asc" } });
  return {
    ok: true,
    vin: v.vin,
    variant: v.variant.name,
    purchaseDate: v.purchaseDate.toISOString(),
    cover: coverFor(v.purchaseDate, terms).map((c) => ({ title: c.title, expires: c.expires?.toISOString() ?? null, active: c.active, limits: c.limits })),
  };
}

// ── Claim ────────────────────────────────────────────────────────────────────

const claimSchema = z.object({
  vin: vinField,
  phone: phoneField,
  component: z.enum(["BATTERY_PACK", "MOTOR", "CONTROLLER", "CHASSIS", "ELECTRICS", "OTHER"], { error: "Choose the component." }),
  description: z.string().trim().min(20, "Describe the problem in a sentence or two (at least 20 characters).").max(3000),
  odometerKm: z.coerce.number().int().min(0).max(1_000_000).optional().or(z.literal("").transform(() => undefined)),
  hours: z.coerce.number().int().min(0).max(100_000).optional().or(z.literal("").transform(() => undefined)),
  preferredDate: z.iso.date().optional().or(z.literal("")),
  preferredTime: z.enum(["morning", "afternoon", "any"]).optional().default("any"),
  consent: consentField,
  website: honeypotField,
});

export async function raiseClaim(_prev: WarrantyFormState, formData: FormData): Promise<WarrantyFormState> {
  const parsed = claimSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const stop = await limited("warranty-claim", 5);
  if (stop) return stop;
  const d = parsed.data;
  const v = await db.ownedVehicle.findUnique({ where: { vin: d.vin }, select: { id: true, phone: true } });
  if (!v || v.phone !== d.phone) return { status: "error", message: NOT_FOUND, errors: { vin: "Check the VIN.", phone: "Check the phone number." } };
  const media = await claimUploads(formData.getAll("media").map(String), "CLAIM_MEDIA");

  const c = await db.warrantyClaim.create({
    data: {
      ref: makeRef("WC"),
      vehicleId: v.id,
      component: d.component,
      description: d.description,
      odometerKm: d.odometerKm ?? null,
      hours: d.hours ?? null,
      preferredSlot: d.preferredDate ? { date: d.preferredDate, time: d.preferredTime } : undefined,
      consentAt: new Date(),
      consentVersion: site.privacyVersion,
      events: { create: { status: "SUBMITTED" } },
      uploads: media.length ? { connect: media.map((id) => ({ id })) } : undefined,
    },
  });
  await emailClaim(c.id);
  return { status: "ok", url: `${new URL(claimUrl(c)).pathname}?new=1` };
}

// ── Warranty service slot (after approval) ───────────────────────────────────

export async function bookWarrantyService(token: string, input: { location: string; start: string; holdToken: string | null }): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const stop = await limited("book", 6);
  if (stop) return { ok: false, error: stop.message };
  const c = await claimFromToken(token);
  if (!c) return { ok: false, error: "This link has expired or was replaced by a newer one." };
  if (c.status !== "APPROVED") return { ok: false, error: "Slots open once the claim is approved." };
  const p = z.object({ location: z.string().min(1).max(40), start: z.iso.datetime(), holdToken: z.string().uuid().nullable() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Choose a date and time." };

  const minutes = await durationFor("WARRANTY", { locationId: p.data.location });
  const start = new Date(p.data.start);
  const repair = await db.serviceType.findUnique({ where: { slug: "warranty-repair" }, select: { id: true } });
  const r = await engine.confirm({
    holdToken: p.data.holdToken,
    locationId: p.data.location,
    kind: "SERVICE_BAY",
    start,
    durationMinutes: minutes,
    create: async (tx, slot) => {
      const b = await tx.booking.create({
        data: {
          ref: bookingRef("WARRANTY"),
          kind: "WARRANTY",
          locationId: p.data.location,
          resourceId: slot.resourceId,
          seat: slot.seat,
          startsAt: start,
          endsAt: new Date(start.getTime() + minutes * 60_000),
          variantId: c.vehicle.variantId,
          vin: c.vehicle.vin,
          vehicleId: c.vehicle.id,
          claimId: c.id,
          name: c.vehicle.ownerName,
          phone: c.vehicle.phone,
          email: c.vehicle.email,
          details: { claimRef: c.ref, component: c.component },
          consentAt: c.consentAt,
          consentVersion: c.consentVersion,
          serviceTypes: repair ? { create: [{ serviceTypeId: repair.id }] } : undefined,
          events: { create: { status: "BOOKED", note: `Warranty work for claim ${c.ref}` } },
        },
        select: { id: true },
      });
      await tx.warrantyClaim.update({ where: { id: c.id }, data: { status: "SERVICE_SCHEDULED", events: { create: { status: "SERVICE_SCHEDULED" } } } });
      return b.id;
    },
  });
  if (!r.ok) return { ok: false, error: r.reason === "full" ? "That slot was just taken. Please choose another." : "That time isn't available. Please choose another." };
  await emailBooking(r.bookingId, "confirmed");
  await emailClaim(c.id);
  const b = await db.booking.findUniqueOrThrow({ where: { id: r.bookingId }, select: { id: true, manageVersion: true, startsAt: true } });
  return { ok: true, url: `${new URL(manageUrl(b)).pathname}?new=1` };
}

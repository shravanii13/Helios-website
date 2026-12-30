/**
 * Delivery estimate and fee by pincode, from data/shipping.json (validated here,
 * so a bad value fails the build and `npm run data:check`).
 */
import { z } from "zod";
import raw from "@data/shipping.json";

export const pincodeField = z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit Indian pincode.");

export const shippingSchema = z.object({
  _readme: z.string().optional(),
  pickup: z.object({ enabled: z.boolean(), label: z.string().min(1), note: z.string().min(1) }),
  /** null = to be confirmed; no delivery is offered until it and the zone's fee and days are set. */
  dispatchDays: z.int().min(0).max(30).nullable(),
  zones: z
    .array(
      z.object({
        name: z.string().min(1),
        pincodePrefixes: z.array(z.string().regex(/^\d{0,6}$/)),
        days: z.tuple([z.int().min(0), z.int().min(0)]).refine(([a, b]) => a <= b, "days: min must be ≤ max").nullable(),
        feePaise: z.int().min(0).max(10_000_000).nullable(),
      }),
    )
    .min(1),
  notServiceablePrefixes: z.array(z.string().regex(/^\d{1,6}$/)),
});

// The browser tests need a courier to check out with; only they set this (playwright.config.ts).
const testRules = process.env.E2E_FIXTURES === "1" ? process.env.E2E_SHIPPING_RULES : undefined;
export const shipping = shippingSchema.parse(testRules ? JSON.parse(testRules) : raw);

export type Quote = { zone: string; feePaise: number; minDays: number; maxDays: number; label: string };

export type ShippingRules = typeof shipping;
/** False while no area has a confirmed fee and time: delivery can't be chosen yet. */
export const deliveryPriced = (rules: ShippingRules = shipping) => rules.dispatchDays !== null && rules.zones.some((z) => z.feePaise !== null && z.days !== null);
export const noDeliveryMessage = (rules: ShippingRules = shipping) =>
  deliveryPriced(rules) ? "We can't deliver to that pincode. Choose pickup, or contact us." : "Delivery charges and times are to be confirmed. Choose workshop pickup for now.";

/** Delivery quote for a pincode, or null if we don't deliver there (or haven't set the fee yet). `extraDays` = longest lead time in the order. */
export function deliveryQuote(pincode: string, extraDays = 0, rules = shipping): Quote | null {
  if (!pincodeField.safeParse(pincode).success) return null;
  if (rules.notServiceablePrefixes.some((p) => pincode.startsWith(p))) return null;
  let best: { zone: (typeof rules.zones)[number]; len: number } | null = null;
  for (const zone of rules.zones)
    for (const p of zone.pincodePrefixes) if (pincode.startsWith(p) && (!best || p.length > best.len)) best = { zone, len: p.length };
  if (!best) return null;
  const { feePaise, days } = best.zone;
  if (feePaise === null || days === null || rules.dispatchDays === null) return null;
  const minDays = rules.dispatchDays + extraDays + days[0];
  const maxDays = rules.dispatchDays + extraDays + days[1];
  return { zone: best.zone.name, feePaise, minDays, maxDays, label: `${minDays}–${maxDays} working days` };
}

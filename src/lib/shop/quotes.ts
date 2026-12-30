import "server-only";
import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { quoteReady, quoteReceived } from "@/lib/email/order-templates";
import { staffNotice } from "@/lib/email/templates";
import { signLink, siteUrl, verifyLink } from "@/lib/links";
import { makeRef } from "@/lib/booking/service";
import { formatINR } from "@/lib/money";
import { orderNumber, orderPath } from "./orders";
import { deliveryQuote, noDeliveryMessage } from "./shipping";

/** Request for quote (PROMPT.md §4.8): customer request → staff quote → customer accepts and pays online. */

export const requestedItem = z.object({ description: z.string().trim().min(2).max(200), partNumber: z.string().trim().max(40).optional().default(""), qty: z.coerce.number().int().min(1).max(1000) });
export const quotedItem = z.object({ description: z.string().min(1).max(200), qty: z.int().min(1).max(1000), unitPricePaise: z.int().min(0), leadTimeDays: z.int().min(0).max(365).nullable() });
export type QuotedItem = z.infer<typeof quotedItem>;

export function quoteUrl(q: { id: string; accessVersion: number }) {
  return siteUrl(`/quote/${signLink(q.id, "quote", q.accessVersion, new Date(Date.now() + 180 * 86_400_000))}`);
}

export async function quoteFromToken(token: string) {
  const p = verifyLink(decodeURIComponent(token), "quote");
  if (!p) return null;
  const q = await db.quoteRequest.findUnique({ where: { id: p.i }, include: { uploads: { select: { id: true, originalName: true } }, order: { select: { id: true, accessVersion: true, status: true, paidAt: true } } } });
  return q && q.accessVersion === p.v ? q : null;
}

export async function emailQuoteReceived(id: string) {
  const q = await db.quoteRequest.findUniqueOrThrow({ where: { id } });
  const items = z.array(requestedItem).parse(q.items);
  await sendEmail({ template: "quote.received", to: q.email, related: { type: "QuoteRequest", id }, ...quoteReceived({ ref: q.ref, name: q.name, items }, quoteUrl(q)) });
  await sendEmail({
    template: "staff.quote.received",
    to: site.email,
    related: { type: "QuoteRequest", id },
    ...staffNotice(`Quote request ${q.ref}`, [["From", `${q.name}${q.organisation ? `, ${q.organisation}` : ""}`], ["Items", items.map((i) => `${i.qty} × ${i.description}`).join("; ")]]),
  });
}

export const newQuoteRef = () => makeRef("RFQ");

/** Staff: send a quote (admin UI in Phase 7). */
export async function sendQuote(id: string, items: QuotedItem[], validUntil: Date | null, note?: string) {
  const parsed = z.array(quotedItem).min(1).parse(items);
  const total = parsed.reduce((n, i) => n + i.unitPricePaise * i.qty, 0);
  const q = await db.quoteRequest.update({ where: { id }, data: { status: "QUOTED", quotedItems: parsed, quotedTotalPaise: total, validUntil, staffNote: note ?? null } });
  await sendEmail({ template: "quote.ready", to: q.email, related: { type: "QuoteRequest", id }, ...quoteReady({ ref: q.ref, name: q.name, totalPaise: total, validUntil }, quoteUrl(q)) });
  return q;
}

/**
 * Customer accepts a quote: it becomes an order (kind QUOTE) at the quoted
 * prices, plus delivery by pincode if they choose delivery. Idempotent: a
 * second accept returns the existing order. Payment then uses the same Razorpay flow.
 */
export async function acceptQuote(
  id: string,
  f: { fulfilment: "PICKUP" | "DELIVERY"; address?: { line1: string; line2?: string; city: string; state: string; pincode: string } },
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const q = await db.quoteRequest.findUnique({ where: { id }, include: { order: true } });
  if (!q) return { ok: false, error: "Quote not found." };
  if (q.order) return { ok: true, path: orderPath(q.order) };
  if (q.status !== "QUOTED" || q.quotedTotalPaise === null) return { ok: false, error: "This quote isn't ready to accept." };
  if (q.validUntil && q.validUntil.getTime() < Date.now()) return { ok: false, error: `This quote expired. Reply to the quote email or write to ${site.email} for a fresh one.` };
  const items = z.array(quotedItem).parse(q.quotedItems);
  const lead = Math.max(0, ...items.map((i) => i.leadTimeDays ?? 0));
  const ship = f.fulfilment === "DELIVERY" ? deliveryQuote(f.address?.pincode ?? "", lead) : null;
  if (f.fulfilment === "DELIVERY" && !ship) return { ok: false, error: noDeliveryMessage() };

  const order = await db.$transaction(async (tx) => {
    const claimed = await tx.quoteRequest.updateMany({ where: { id, status: "QUOTED" }, data: { status: "ACCEPTED" } });
    if (claimed.count !== 1) return tx.order.findUnique({ where: { quoteId: id } });
    return tx.order.create({
      data: {
        number: orderNumber(),
        kind: "QUOTE",
        status: "PENDING_PAYMENT",
        fulfilment: f.fulfilment,
        name: q.name,
        email: q.email,
        phone: q.phone,
        addressLine1: f.address?.line1,
        addressLine2: f.address?.line2 || null,
        city: f.address?.city,
        state: f.address?.state,
        pincode: f.address?.pincode,
        subtotalPaise: q.quotedTotalPaise!,
        shippingPaise: ship?.feePaise ?? 0,
        totalPaise: q.quotedTotalPaise! + (ship?.feePaise ?? 0),
        deliveryEstimate: ship?.label ?? null,
        
        consentAt: q.consentAt,
        consentVersion: q.consentVersion,
        quoteId: id,
        items: { create: items.map((i) => ({ sku: "QUOTE", partNumber: "CUSTOM", name: i.description, unitPricePaise: i.unitPricePaise, qty: i.qty, preorder: (i.leadTimeDays ?? 0) > 0, leadTimeDays: i.leadTimeDays })) },
        events: { create: { status: "PENDING_PAYMENT", note: `From quote ${q.ref} (${formatINR(q.quotedTotalPaise!)})` } },
      },
    });
  });
  return order ? { ok: true, path: orderPath(order) } : { ok: false, error: "Couldn't create the order. Please try again." };
}

export const quoteExpired = (validUntil: Date | null, now = new Date()) => (validUntil ? validUntil.getTime() < now.getTime() : false);

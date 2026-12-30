"use server";

import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { acceptQuote, emailQuoteReceived, newQuoteRef, quoteFromToken, quoteUrl, requestedItem } from "@/lib/shop/quotes";
import { pincodeField } from "@/lib/shop/shipping";
import { claimUploads } from "@/lib/storage/uploads";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { consentField, emailField, fieldErrors, honeypotField, nameField, phoneField } from "@/lib/validation";

export type QuoteFormState = { status: "idle" } | { status: "ok"; path: string } | { status: "error"; message: string; errors?: Record<string, string> };

const schema = z.object({
  items: z.string().transform((s, ctx) => {
    try {
      return JSON.parse(s);
    } catch {
      ctx.addIssue({ code: "custom", message: "List at least one item." });
      return z.NEVER;
    }
  }).pipe(z.array(requestedItem, { error: "Each item needs a description (2+ characters) and a quantity." }).min(1, "List at least one item.").max(20, "Up to 20 items per request.")),
  notes: z.string().trim().max(2000).optional().default(""),
  name: nameField,
  organisation: z.string().trim().max(120).optional().default(""),
  phone: phoneField,
  email: emailField,
  consent: consentField,
  website: honeypotField,
});

/** Request for quote: bulk or custom parts (PROMPT.md §4.8). */
export async function submitQuote(_prev: QuoteFormState, formData: FormData): Promise<QuoteFormState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    if (errors.website) return { status: "error", message: "Something went wrong. Please try again." };
    return { status: "error", message: "Please check the highlighted fields.", errors };
  }
  const rl = await rateLimit(`rfq:${await clientIpHash()}`, { limit: 5, windowSeconds: 600 });
  if (!rl.ok) return { status: "error", message: `Too many requests. Please try again later or email ${site.email}.` };
  const d = parsed.data;
  const drawings = await claimUploads(formData.getAll("drawings").map(String), "RFQ_DRAWING");
  const q = await db.quoteRequest.create({
    data: {
      ref: newQuoteRef(),
      name: d.name,
      email: d.email,
      phone: d.phone,
      organisation: d.organisation || null,
      items: d.items,
      notes: d.notes || null,
      consentAt: new Date(),
      consentVersion: site.privacyVersion,
      uploads: drawings.length ? { connect: drawings.map((id) => ({ id })) } : undefined,
    },
  });
  await emailQuoteReceived(q.id);
  return { status: "ok", path: `${new URL(quoteUrl(q)).pathname}?new=1` };
}

const acceptSchema = z
  .object({
    fulfilment: z.enum(["PICKUP", "DELIVERY"]),
    line1: z.string().trim().max(120).optional().default(""),
    line2: z.string().trim().max(120).optional().default(""),
    city: z.string().trim().max(60).optional().default(""),
    state: z.string().trim().max(60).optional().default(""),
    pincode: z.string().trim().optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (d.fulfilment !== "DELIVERY") return;
    if (d.line1.length < 3) ctx.addIssue({ code: "custom", path: ["line1"], message: "Enter the street address." });
    if (d.city.length < 2) ctx.addIssue({ code: "custom", path: ["city"], message: "Enter the city." });
    if (d.state.length < 2) ctx.addIssue({ code: "custom", path: ["state"], message: "Enter the state." });
    if (!pincodeField.safeParse(d.pincode).success) ctx.addIssue({ code: "custom", path: ["pincode"], message: "Enter a 6-digit Indian pincode." });
  });

/** Accept a quote → an order at the quoted prices, ready to pay. */
export async function acceptQuoteAction(token: string, input: Record<string, string>): Promise<{ ok: true; path: string; orderToken: string } | { ok: false; error: string; errors?: Record<string, string> }> {
  const rl = await rateLimit(`rfq-accept:${await clientIpHash()}`, { limit: 10, windowSeconds: 600 });
  if (!rl.ok) return { ok: false, error: "Too many attempts. Please wait a few minutes." };
  const q = await quoteFromToken(token);
  if (!q) return { ok: false, error: "This quote link has expired." };
  const p = acceptSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Please check the highlighted fields.", errors: fieldErrors(p.error) };
  const d = p.data;
  const r = await acceptQuote(q.id, { fulfilment: d.fulfilment, address: d.fulfilment === "DELIVERY" ? { line1: d.line1, line2: d.line2, city: d.city, state: d.state, pincode: d.pincode } : undefined });
  return r.ok ? { ok: true, path: r.path, orderToken: r.path.split("/").pop()! } : r;
}

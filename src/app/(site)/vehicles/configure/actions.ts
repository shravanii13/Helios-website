"use server";

import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { leadAcknowledged, staffNotice } from "@/lib/email/templates";
import { formatINR } from "@/lib/money";
import { getVariantsFull } from "@/lib/catalogue/queries";
import { configTotal, parseConfig } from "@/lib/configurator";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { consentField, emailField, fieldErrors, honeypotField, nameField, phoneField } from "@/lib/validation";

export type LeadFormState =
  | { status: "idle" }
  | { status: "ok"; ref: string }
  | { status: "error"; message: string; errors?: Record<string, string>; values?: Record<string, string> };

const schema = z.object({
  name: nameField,
  phone: phoneField,
  email: emailField,
  message: z.string().trim().max(1000, "Keep the message under 1,000 characters.").optional().default(""),
  consent: consentField,
  website: honeypotField, // honeypot
  v: z.string().max(60),
  c: z.string().max(60),
  a: z.string().max(400).optional().default(""),
});

/**
 * "Talk to sales" from the configurator summary (PROMPT.md §4.2).
 * Server-side zod validation, a per-IP rate limit, consent recorded with the
 * policy version, and the price recomputed from the catalogue, never taken from
 * the browser.
 */
export async function submitSalesLead(_prev: LeadFormState, formData: FormData): Promise<LeadFormState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const values = { name: raw.name ?? "", phone: raw.phone ?? "", email: raw.email ?? "", message: raw.message ?? "" };

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    if (errors.website) return { status: "ok", ref: "—" }; // bot: pretend success, store nothing
    return { status: "error", message: "Please check the highlighted fields.", errors, values };
  }

  const rl = await rateLimit(`sales-lead:${await clientIpHash()}`, { limit: 5, windowSeconds: 600 });
  if (!rl.ok) {
    return {
      status: "error",
      message: `Too many requests from this connection. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s), or email ${site.email}.`,
      values,
    };
  }

  const d = parsed.data;
  const variants = await getVariantsFull();
  const cfg = parseConfig(new URLSearchParams({ v: d.v, c: d.c, a: d.a }), variants);
  if (!cfg) return { status: "error", message: "The configuration couldn't be read. Please reload the page and try again.", values };

  try {
    const lead = await db.lead.create({
      data: {
        type: "SALES",
        name: d.name,
        phone: d.phone,
        email: d.email,
        message: d.message || null,
        config: {
          variant: { slug: cfg.variant.slug, name: cfg.variant.name },
          livery: cfg.livery && { slug: cfg.livery.slug, name: cfg.livery.name },
          addons: cfg.addons.map((a) => ({ slug: a.slug, name: a.name })),
          totalPaise: configTotal(cfg),
        },
        consentAt: new Date(),
        consentVersion: site.privacyVersion,
      },
      select: { id: true },
    });
    const total = configTotal(cfg);
    const summary = `${[cfg.variant.name, cfg.livery?.name].filter(Boolean).join(", ")}${cfg.addons.length ? `, ${cfg.addons.map((a) => a.name).join(", ")}` : ""}${total !== null ? ` (${formatINR(total)})` : ""}`;
    await sendEmail({ template: "lead.sales.ack", to: d.email, related: { type: "Lead", id: lead.id }, ...leadAcknowledged({ name: d.name, kind: "SALES", summary }) });
    await sendEmail({
      template: "staff.lead.sales",
      to: site.email,
      related: { type: "Lead", id: lead.id },
      ...staffNotice("New sales enquiry", [["Name", d.name], ["Phone", d.phone], ["Email", d.email], ["Build", summary], ...(d.message ? ([["Message", d.message]] as [string, string][]) : [])]),
    });
    return { status: "ok", ref: lead.id.slice(-6).toUpperCase() };
  } catch (e) {
    console.error("submitSalesLead failed", e);
    return { status: "error", message: `Something went wrong on our side. Please try again, or email ${site.email}.`, values };
  }
}

"use server";

import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { leadAcknowledged, staffNotice } from "@/lib/email/templates";
import { formatINR } from "@/lib/money";
import { getFinanceOptions, getVariantsFull } from "@/lib/catalogue/queries";
import { configTotal, formatRate, parseConfig } from "@/lib/configurator";
import { hasRates, quote } from "@/lib/finance/calculator";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { consentField, emailField, fieldErrors, honeypotField, nameField, phoneField } from "@/lib/validation";

export type FinanceLeadState =
  | { status: "idle" }
  | { status: "ok"; ref: string }
  | { status: "error"; message: string; errors?: Record<string, string>; values?: Record<string, string> };

const int = z.coerce.number().int().nonnegative().optional();

/** Name, phone, email, preferred option and the build. Nothing more (PROMPT.md §4.9). */
const schema = z.object({
  name: nameField,
  phone: phoneField,
  email: emailField,
  option: z.string().trim().min(1, "Choose an option.").max(60),
  consent: consentField,
  website: honeypotField,
  v: z.string().max(60),
  c: z.string().max(60).optional().default(""),
  a: z.string().max(400).optional().default(""),
  // The calculator scenario on screen, so the team can see what was being looked at.
  down: int,
  months: int,
  rate: int,
});

export async function submitFinanceLead(_prev: FinanceLeadState, formData: FormData): Promise<FinanceLeadState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const values = { name: raw.name ?? "", phone: raw.phone ?? "", email: raw.email ?? "", option: raw.option ?? "" };

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    if (errors.website) return { status: "ok", ref: "—" }; // bot: pretend success, store nothing
    return { status: "error", message: "Please check the highlighted fields.", errors, values };
  }

  const rl = await rateLimit(`finance-lead:${await clientIpHash()}`, { limit: 5, windowSeconds: 600 });
  if (!rl.ok) {
    return { status: "error", message: `Too many requests from this connection. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s), or email ${site.email}.`, values };
  }

  const d = parsed.data;
  const [variants, options] = await Promise.all([getVariantsFull(), getFinanceOptions()]);
  const option = options.find((o) => o.slug === d.option);
  if (!option) return { status: "error", message: "Please check the highlighted fields.", errors: { option: "Choose one of the options listed." }, values };
  const cfg = parseConfig(new URLSearchParams({ v: d.v, c: d.c, a: d.a }), variants);
  if (!cfg) return { status: "error", message: "The build couldn't be read. Please reload the page and try again.", values };

  // Recompute the scenario on the server, inside the option's published limits.
  const total = configTotal(cfg);
  const scenario =
    total !== null && hasRates(option) && d.months
      ? quote({ pricePaise: total, downPaise: d.down ?? 0, months: d.months, rateBps: d.rate ?? option.rateMinBps }, option)
      : null;

  try {
    const row = await db.financeOption.findUnique({ where: { slug: option.slug }, select: { id: true } });
    const lead = await db.lead.create({
      data: {
        type: "FINANCE",
        name: d.name,
        phone: d.phone,
        email: d.email,
        financeOptionId: row?.id ?? null,
        config: {
          variant: { slug: cfg.variant.slug, name: cfg.variant.name },
          livery: cfg.livery && { slug: cfg.livery.slug, name: cfg.livery.name },
          addons: cfg.addons.map((a) => ({ slug: a.slug, name: a.name })),
          totalPaise: total,
          ...(scenario ? { scenario: { downPaise: scenario.downPaise, months: scenario.months, rateBps: scenario.rateBps, emiPaise: scenario.emiPaise, indicative: true } } : {}),
        },
        consentAt: new Date(),
        consentVersion: site.privacyVersion,
      },
      select: { id: true },
    });
    const build = `${[cfg.variant.name, cfg.livery?.name].filter(Boolean).join(", ")}${cfg.addons.length ? `, ${cfg.addons.map((a) => a.name).join(", ")}` : ""}${total !== null ? ` (${formatINR(total)})` : ""}`;
    const plan = scenario ? `${formatINR(scenario.downPaise)} down, ${scenario.months} months at ${formatRate(scenario.rateBps)}: about ${formatINR(scenario.emiPaise)}/month (indicative)` : null;
    const summary = `${option.name} for ${build}`;
    await sendEmail({ template: "lead.finance.ack", to: d.email, related: { type: "Lead", id: lead.id }, ...leadAcknowledged({ name: d.name, kind: "FINANCE", summary }) });
    await sendEmail({
      template: "staff.lead.finance",
      to: site.email,
      related: { type: "Lead", id: lead.id },
      ...staffNotice("New finance callback request", [["Name", d.name], ["Phone", d.phone], ["Email", d.email], ["Option", option.name], ["Build", build], ...(plan ? ([["Calculator", plan]] as [string, string][]) : [])]),
    });
    return { status: "ok", ref: lead.id.slice(-6).toUpperCase() };
  } catch (e) {
    console.error("submitFinanceLead failed", e);
    return { status: "error", message: `Something went wrong on our side. Please try again, or email ${site.email}.`, values };
  }
}

import "server-only";
import { tool, type Tool, type ToolSet } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { slotsFor, daysFor } from "@/lib/booking/slot-query";
import { istTimeLabel } from "@/lib/booking/time";
import { getFinanceOptions, getVariantsFull } from "@/lib/catalogue/queries";
import { defaultScenario, hasRates, quote } from "@/lib/finance/calculator";
import { formatINR, formatLakh, gstNote } from "@/lib/money";
import { rateLimit } from "@/lib/rate-limit";
import { findProducts, stockStatus } from "@/lib/shop/catalogue";
import { emailField, phoneField } from "@/lib/validation";
import { COMPONENT_LABEL, coverFor, normaliseVin, VIN_RE } from "@/lib/warranty";
import { LIMITS } from "./config";

/**
 * The chatbot's tools (PROMPT.md §4.10). All run on the server. Every result has
 * a plain-English `summary`; `card` asks the panel to show something tappable.
 * Nothing here books, buys or writes a ticket: the customer does that.
 */
export type ChatCard =
  | { type: "booking"; kind: "TEST_RIDE" | "SERVICE"; location: string; locationName: string; start: string; variant?: string; variants?: { slug: string; name: string }[]; services?: string[]; label: string; name: string; phone: string; email: string; href: string }
  | { type: "handoff"; summary: string }
  | { type: "link"; href: string; label: string };

export type ToolResult = { summary: string; card?: ChatCard; [k: string]: unknown };

/**
 * All the AI provider ever sees of a tool result. Cards stay between this server
 * and the visitor: a booking card holds the contact details they typed.
 */
export const forModel = (r: ToolResult) => (r.serviceSlugs ? `${r.summary} Slugs: ${JSON.stringify(r.serviceSlugs)}` : r.summary);

export type ToolContext = { ipHash: string; question: string; sessionId: string };

const TOO_MANY = { summary: "Too many lookups from this connection. Please wait a few minutes." };
const lookupAllowed = async (ctx: ToolContext) => (await rateLimit(`chat-lookup:${ctx.ipHash}`, LIMITS.lookupsPerIp)).ok;

const price = (p: number | null) => (p == null ? "price on request" : formatINR(p));
const variantPrice = (v: { basePricePaise: number | null; priceConfirmed: boolean; gstIncluded: boolean | null }) =>
  v.basePricePaise == null ? "price to be confirmed" : [formatLakh(v.basePricePaise), gstNote(v.gstIncluded)].filter(Boolean).join(" ");

async function findVariant(slugOrName?: string) {
  const all = await getVariantsFull();
  if (!slugOrName) return undefined;
  // "Helios Farm", "farm" and "farming" all mean the same variant.
  const k = slugOrName.toLowerCase().trim().replace(/^helios\s+/, "").replace(/\s+/g, "-");
  return k ? all.find((v) => v.slug === k || v.slug.startsWith(k)) : undefined;
}

const bookingFields = {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Wanted date, YYYY-MM-DD (India time)"),
  time: z.string().regex(/^\d{2}:\d{2}$/).optional().describe("Wanted start time, 24-hour HH:mm"),
  name: z.string().max(80).optional(),
  phone: z.string().max(20).optional(),
  email: z.string().max(120).optional(),
};
type BookingInput = { date?: string; time?: string; name?: string; phone?: string; email?: string };

async function slotReport(kind: "TEST_RIDE" | "SERVICE", input: BookingInput, extra: { variant?: string; services?: string[] }) {
  const href =
    kind === "TEST_RIDE"
      ? `/test-ride${extra.variant ? `?variant=${encodeURIComponent(extra.variant)}` : ""}`
      : `/service${extra.services?.length ? `?service=${encodeURIComponent(extra.services[0])}` : ""}`;
  const link: ChatCard = { type: "link", href, label: kind === "TEST_RIDE" ? "Open the test ride form" : "Open the service form" };
  const loc = await db.location.findFirst({
    where: { active: true, resources: { some: { kind: kind === "TEST_RIDE" ? "TEST_RIDE" : "SERVICE_BAY", active: true } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  if (!loc) return { summary: "No location is taking bookings right now.", card: link };
  const q = { kind, location: loc.id, services: extra.services?.join(",") };
  const days: string[] = await daysFor(q);
  if (!input.date) {
    return { summary: days.length ? `Open dates at ${loc.name}: ${days.slice(0, 7).join(", ")}. Which date suits you?` : "No dates are open for booking right now.", days: days.slice(0, 14), card: link };
  }
  const r = days.includes(input.date) ? await slotsFor(q, input.date) : null;
  const free = (r?.slots ?? []).filter((s) => s.free > 0);
  const times = free.map((s) => istTimeLabel(new Date(s.start)));
  if (!free.length) return { summary: `No free slots on ${input.date} at ${loc.name}. Open dates: ${days.slice(0, 5).join(", ") || "none"}.`, card: link };
  const hhmm = (start: string) => new Date(start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const chosen = input.time ? free.find((s) => hhmm(s.start) === input.time) : undefined;
  if (!chosen) return { summary: `Free times on ${input.date} at ${loc.name} (IST): ${times.join(", ")}.${input.time ? ` ${input.time} isn't available.` : " Which time would you like?"}`, card: link };
  const label = `${input.date}, ${istTimeLabel(new Date(chosen.start))} IST at ${loc.name}`;
  const card: ChatCard = {
    type: "booking", kind, location: loc.id, locationName: loc.name, start: new Date(chosen.start).toISOString(),
    variant: extra.variant, services: extra.services, label,
    variants: kind === "TEST_RIDE" ? (await getVariantsFull()).map((v) => ({ slug: v.slug, name: v.name })) : undefined,
    name: input.name ?? "", phone: input.phone ?? "", email: input.email ?? "", href,
  };
  return { summary: `${label} is free. Nothing is booked yet: please check the card and confirm it yourself.`, card };
}

export function buildTools(ctx: ToolContext) {
  const tools = {
    getSpecs: tool({
      description: "Specifications, price and features of one Helios variant.",
      inputSchema: z.object({ variant: z.string().max(40).describe("Variant slug such as mining, or its name") }),
      execute: async ({ variant }): Promise<ToolResult> => {
        const v = await findVariant(variant);
        if (!v) return { summary: "I don't have a variant by that name." };
        const lines = v.specGroups.map((g) => `${g.title}: ${g.items.map((i) => `${i.label} ${i.value ?? "not confirmed yet"}${i.value && i.unit ? ` ${i.unit}` : ""}`).join("; ")}`);
        return { summary: `${v.name}: ${variantPrice(v)}. ${lines.join(". ") || "Specifications are not confirmed yet"}.`, variant: v.slug };
      },
    }),
    compareVariants: tool({
      description: "Side-by-side headline specs and prices of the Helios variants.",
      inputSchema: z.object({ variants: z.array(z.string().max(40)).max(3).optional() }),
      execute: async ({ variants }): Promise<ToolResult> => {
        const all = await getVariantsFull();
        const picked = variants?.length ? (await Promise.all(variants.map(findVariant))).filter((v) => v !== undefined) : all;
        const rows = (picked.length ? picked : all).map((v) => `${v.name}: ${variantPrice(v)}; ${v.headline.map((h) => `${h.label} ${h.value ?? "not confirmed yet"}${h.value && h.unit ? ` ${h.unit}` : ""}`).join(", ")}`);
        return { summary: rows.join(". "), card: { type: "link", href: "/vehicles/variants", label: "Full comparison" } };
      },
    }),
    searchParts: tool({
      description: "Search spare parts and merchandise, with live price and stock.",
      inputSchema: z.object({ query: z.string().max(60).describe("Part name, part number or SKU. Empty lists everything."), variant: z.string().max(40).optional() }),
      execute: async ({ query, variant }): Promise<ToolResult> => {
        const found = await findProducts({ q: query, variant: (await findVariant(variant))?.slug });
        if (!found.length) return { summary: "No parts match that search.", card: { type: "link", href: "/parts", label: "Browse parts" } };
        const rows = found.slice(0, 6).map((p) => `${p.name} (${p.partNumber ?? p.sku}): ${[price(p.pricePaise), gstNote(p.gstIncluded)].filter(Boolean).join(" ")}, ${stockStatus(p).label}`);
        return { summary: `${rows.join(". ")}.${found.length > 6 ? ` And ${found.length - 6} more.` : ""}`, card: { type: "link", href: `/shop?q=${encodeURIComponent(query)}`, label: "Open in the shop" } };
      },
    }),
    checkTestRideSlots: tool({
      description: "Free test ride dates and times. Pass date and time, plus any contact details the customer gave, to show a confirm card. This never books.",
      inputSchema: z.object({ ...bookingFields, variant: z.string().max(40).optional() }),
      execute: async ({ variant, ...input }): Promise<ToolResult> => slotReport("TEST_RIDE", input, { variant: (await findVariant(variant))?.slug }),
    }),
    checkServiceSlots: tool({
      description: "Free service workshop dates and times for the chosen service types. This never books.",
      inputSchema: z.object({ ...bookingFields, services: z.array(z.string().max(60)).max(5).optional().describe("Service type slugs") }),
      execute: async ({ services, ...input }): Promise<ToolResult> => {
        const known = await db.serviceType.findMany({ where: { active: true, slug: { in: services ?? [] } }, select: { slug: true } });
        if (!known.length) {
          const all = await db.serviceType.findMany({ where: { active: true, slug: { not: "warranty-repair" } }, orderBy: { sort: "asc" }, select: { slug: true, name: true } });
          if (!all.length) return { summary: "The list of services isn't published yet.", card: { type: "link", href: "/contact", label: "Contact page" } };
          return { summary: `Which service do you need? ${all.map((s) => s.name).join(", ")}.`, serviceSlugs: all };
        }
        return slotReport("SERVICE", input, { services: known.map((k) => k.slug) });
      },
    }),
    getOrderStatus: tool({
      description: "Status of one order. Needs the order number AND the email or mobile number used on it, both given by the customer in this chat.",
      inputSchema: z.object({ orderId: z.string().max(30), contact: z.string().max(120).describe("Email address or mobile number on the order") }),
      execute: async ({ orderId, contact }): Promise<ToolResult> => {
        if (!(await lookupAllowed(ctx))) return TOO_MANY;
        const miss = { summary: "I couldn't find an order with those details. Please check the order number and the email or mobile number used." };
        const email = emailField.safeParse(contact.trim());
        const phone = phoneField.safeParse(contact.trim());
        if (!email.success && !phone.success) return miss;
        const o = await db.order.findUnique({ where: { number: orderId.trim().toUpperCase() }, include: { items: true } });
        if (!o || !((email.success && o.email === email.data) || (phone.success && o.phone === phone.data))) return miss;
        // No name, address or contact details: the status is all that's needed.
        return {
          summary: `Order ${o.number} is ${o.status.toLowerCase().replace(/_/g, " ")}. Items: ${o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}. Total ${formatINR(o.totalPaise)}.`,
          card: { type: "link", href: "/orders/track", label: "Open order tracking" },
        };
      },
    }),
    getWarrantyStatus: tool({
      description: "Warranty cover for one vehicle. Needs the VIN/chassis number AND the registered owner's mobile number, both given by the customer in this chat.",
      inputSchema: z.object({ vin: z.string().max(40), phone: z.string().max(20) }),
      execute: async ({ vin, phone }): Promise<ToolResult> => {
        if (!(await lookupAllowed(ctx))) return TOO_MANY;
        const miss = { summary: "I couldn't find a registered vehicle with that chassis number and mobile number." };
        const v = normaliseVin(vin);
        const p = phoneField.safeParse(phone);
        if (!VIN_RE.test(v) || !p.success) return miss;
        const car = await db.ownedVehicle.findUnique({ where: { vin: v }, include: { variant: { select: { name: true } } } });
        if (!car || car.phone !== p.data) return miss;
        const cover = coverFor(car.purchaseDate, await db.warrantyTerm.findMany());
        const lines = cover.map((c) => `${COMPONENT_LABEL[c.component] ?? c.component}: ${c.tbc ? "cover period not confirmed yet" : c.active ? "covered" : "expired"}${c.expires ? ` until ${c.expires.toISOString().slice(0, 10)}` : ""}${c.limits ? ` (${c.limits})` : ""}`);
        const registered = `${car.variant.name}, bought ${car.purchaseDate.toISOString().slice(0, 10)}`;
        return { registered, summary: `${registered}. ${lines.join(". ")}.`, card: { type: "link", href: "/warranty/claim", label: "Raise a claim" } };
      },
    }),
    calculateEmi: tool({
      description: "Indicative monthly instalment within the published finance options.",
      inputSchema: z.object({
        variant: z.string().max(40),
        option: z.string().max(40).optional().describe("Finance option slug"),
        downPaymentRupees: z.number().int().min(0).optional(),
        months: z.number().int().min(1).max(120).optional(),
        ratePct: z.number().min(0).max(40).optional(),
      }),
      execute: async (input): Promise<ToolResult> => {
        const v = await findVariant(input.variant);
        if (!v || v.basePricePaise == null) return { summary: "Which variant should I work this out for?" };
        const rated = (await getFinanceOptions()).flatMap((x) => (hasRates(x) ? [{ ...x, rateMinBps: x.rateMinBps, rateMaxBps: x.rateMaxBps }] : []));
        const o = rated.find((x) => x.slug === input.option) ?? rated[0];
        if (!o) return { summary: "No finance option with published rates is available yet." };
        const base = defaultScenario(v.basePricePaise, o);
        const q = quote(
          {
            pricePaise: v.basePricePaise,
            downPaise: input.downPaymentRupees != null ? input.downPaymentRupees * 100 : base.downPaise,
            months: input.months ?? base.months,
            rateBps: input.ratePct != null ? Math.round(input.ratePct * 100) : base.rateBps,
          },
          o,
        );
        return {
          summary: `${v.name} on ${o.name}: about ${formatINR(q.emiPaise)} a month for ${q.months} months at ${q.rateBps / 100}% p.a., with ${formatINR(q.downPaise)} down. Indicative only. Final rates and approval depend on the lender.`,
          card: { type: "link", href: `/finance?v=${v.slug}#calc-h`, label: "Open the EMI calculator" },
        };
      },
    }),
    handoffToHuman: tool({
      description: "Show a card so the customer can ask a person to contact them. Use when the data doesn't answer the question, or they ask for a human.",
      inputSchema: z.object({ summary: z.string().max(500).describe("One or two sentences on what they need"), unanswered: z.boolean().optional().describe("true if you could not answer from the data") }),
      execute: async ({ summary, unanswered }): Promise<ToolResult> => {
        if (unanswered) await db.unansweredQuestion.create({ data: { sessionId: ctx.sessionId, question: ctx.question } });
        return { summary: "You can leave your details in the card below and someone from the team will get back to you.", card: { type: "handoff", summary } };
      },
    }),
  } satisfies ToolSet;
  for (const t of Object.values(tools) as Tool[]) t.toModelOutput = ({ output }) => ({ type: "text", value: forModel(output as ToolResult) });
  return tools;
}

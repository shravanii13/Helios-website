import "server-only";
import content from "@data/content.json";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { getFaqs, getFinanceOptions, getVariantsFull } from "@/lib/catalogue/queries";
import { formatINR, formatLakh, gstNote } from "@/lib/money";
import { findProducts } from "@/lib/shop/catalogue";
import { VIN_RE, normaliseVin } from "@/lib/warranty";
import { describeSpecs, matchFaq, matchIntent, NOT_CONFIRMED } from "./faq-intent";
import { buildTools, type ChatCard, type ToolContext, type ToolResult } from "./tools";

/**
 * The rule-based assistant used when there is no AI key, or the AI can't answer. It answers
 * only from the site's own data: missing values are never stated as
 * facts. Lookups, slot cards and handoff go through the same tools as AI mode,
 * so the same checks and rate limits apply.
 */
export type FaqReply = { text: string; cards: ChatCard[] };

const link = (href: string, label: string): ChatCard => ({ type: "link", href, label });
const reply = (text: string, ...cards: (ChatCard | undefined)[]): FaqReply => ({ text, cards: cards.filter((c) => c !== undefined) });
const CONTACT = link("/contact", "Contact page");

type Run = (input: Record<string, unknown>, options: unknown) => Promise<ToolResult>;

export async function answerFaq(question: string, ctx: ToolContext): Promise<FaqReply> {
  const tools = buildTools(ctx);
  const call = (name: keyof typeof tools, input: Record<string, unknown>) => (tools[name].execute as unknown as Run)(input, { toolCallId: name, messages: [] });
  const fromTool = async (name: keyof typeof tools, input: Record<string, unknown>) => {
    const r = await call(name, input);
    return reply(r.summary, r.card);
  };

  const t = question.toLowerCase();
  const email = question.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0]?.replace(/\.$/, "");
  const phone = question.match(/(?:\+91[ -]?)?\b[6-9]\d{9}\b/)?.[0];
  const date = question.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  const time = question.match(/\b([01]\d|2[0-3]):[0-5]\d\b/)?.[0];
  const variants = await getVariantsFull();
  const variant = variants.find((v) => new RegExp(`\\b(${v.slug}|${v.name.toLowerCase().split(" ").pop()})\\b`).test(t));
  const intent = matchIntent(question);
  const faqs = await getFaqs();
  const faq = (slug: string) => faqs.find((f) => f.slug === slug);

  // A question from the FAQ list wins over the broader topic it mentions.
  const listed = intent.topic === "faq" ? faq(intent.faqSlug!) : ["private", "human", "order"].includes(intent.topic) ? undefined : matchFaq(question, faqs);
  if (listed) return reply(listed.answer, link("/faq", "All FAQs"));

  // A chassis number with "warranty" words is a lookup.
  const vin = question.split(/[\s,;:]+/).map(normaliseVin).find((w) => VIN_RE.test(w) && /\d/.test(w) && /[A-Z]/.test(w) && !/^THR-/.test(w) && !w.includes("@"));

  switch (intent.topic) {
    case "private":
      return reply("I can't share anyone else's records or change how I work. To check your own order, send its number with the email or mobile number you used.");
    case "human":
      return fromTool("handoffToHuman", { summary: question.slice(0, 200) });
    case "order": {
      const number = question.match(/THR-[A-Z0-9]{2,}(-[A-Z0-9]+)*/i)?.[0];
      if (!number || !(email || phone)) return reply("Send the order number and the email or mobile number used on it, together in one message.", link("/orders/track", "Order tracking"));
      return fromTool("getOrderStatus", { orderId: number, contact: email ?? phone });
    }
    case "warranty": {
      const terms = await db.warrantyTerm.findMany({ orderBy: { component: "asc" } });
      const unconfirmed = !terms.length || terms.every((w) => w.months === null);
      if (vin && phone) {
        const r = await call("getWarrantyStatus", { vin, phone });
        const registered = typeof r.registered === "string" ? r.registered : null;
        return reply(registered && unconfirmed ? `${registered}. The vehicle is registered; cover periods are ${NOT_CONFIRMED}.` : r.summary, r.card);
      }
      if (vin) return reply("Please send the chassis number and the registered mobile number together.");
      const cover = unconfirmed
        ? `Warranty periods and coverage are ${NOT_CONFIRMED}.`
        : terms.map((w) => `${w.title}: ${[w.months && `${w.months} months`, w.hourLimit && `${w.hourLimit} hours`, w.kmLimit && `${w.kmLimit} km`].filter(Boolean).join(" or ") || NOT_CONFIRMED}`).join("\n");
      return reply(
        `${cover}\n\nTo claim: register your vehicle, then raise a claim with photos and a short description. ${content.warrantyClaimProcess}\n\nTo check your own cover, send your chassis number and registered mobile number.`,
        link("/warranty", "Warranty page"),
      );
    }
    case "test-ride": {
      if (date) return fromTool("checkTestRideSlots", { date, time, variant: variant?.slug, email, phone });
      return reply(
        "To book a test ride: pick a date and time, give your details and confirm. You must be 18 or over with a valid driving licence, which we check in person. Nothing is booked until you confirm it.\n\nSend a date as YYYY-MM-DD (and a time as HH:MM) to see free slots here.",
        link("/test-ride", "Book a test ride"),
      );
    }
    case "service": {
      const types = await db.serviceType.findMany({ where: { active: true, slug: { not: "warranty-repair" } }, orderBy: { sort: "asc" } });
      const named = types.find((s) => s.slug.split("-").some((w) => w.length > 4 && t.includes(w)));
      if (date && named) return fromTool("checkServiceSlots", { date, time, services: [named.slug], email, phone });
      const list = types.length
        ? types.map((s) => `${s.name}: ${s.pricePaise === null ? "priced on inspection" : formatINR(s.pricePaise)}`).join("\n")
        : `The list of services and their prices are ${NOT_CONFIRMED}.`;
      return reply(`${list}\n\nTo book: choose a service, a date and a time, give your details and confirm. Nothing is booked until you confirm it.`, link("/service", "Book a service"));
    }
    case "finance": {
      const options = await getFinanceOptions();
      const known = options.filter((o) => (o.kind === "LOAN" || o.kind === "EMI" ? o.rateMinBps !== null : o.summary));
      const lines = known.map((o) => `${o.name}: ${o.summary}${o.confirmedPartners.length ? ` Partners: ${o.confirmedPartners.join(", ")}.` : ""}`);
      if (known.length < options.length) lines.push(`Loan and EMI terms (rates, tenures, down payment) are ${NOT_CONFIRMED}.`);
      return reply(`${lines.join("\n\n")}\n\n${content.emiDisclaimer}`, link("/finance", "Finance page"));
    }
    case "parts": {
      const word = t.match(/brake|helmet|\bcap\b|\btee\b|chain|battery|motor|tyre|wheel/)?.[0]?.trim();
      const found = word ? await findProducts({ q: word }) : [];
      const rows = found.slice(0, 5).map((p) => {
        const price = p.pricePaise === null ? `price ${NOT_CONFIRMED}` : [formatINR(p.pricePaise), gstNote(p.gstIncluded)].filter(Boolean).join(" ");
        return `${p.name}: ${price}`;
      });
      const intro = rows.length ? rows.join("\n") : word ? "I don't see a part by that name." : "Search spare parts by name or part number on the parts page. Parts that aren't in stock can be pre-ordered, and you can ask for a quote for bulk or custom work.";
      return reply(intro, link("/parts", "Find a part"), link("/parts/quote", "Request a quote"));
    }
    case "price": {
      const lines = (variant ? [variant] : variants).map((v) =>
        v.basePricePaise !== null && v.priceConfirmed ? `${v.name}: ${[formatLakh(v.basePricePaise), gstNote(v.gstIncluded)].filter(Boolean).join(" ")}` : `${v.name}: price ${NOT_CONFIRMED}`,
      );
      return reply(lines.join("\n"), link("/vehicles/variants", "Compare variants"), link("/vehicles/configure", "Configure yours"));
    }
    case "specs": {
      const picked = (variant ? [variant] : variants).map((v) => ({ name: v.name, items: v.specGroups.flatMap((g) => g.items) }));
      return reply(describeSpecs(picked, question), link("/vehicles/specs", "Spec sheet"));
    }
    case "shipping":
      return reply(
        `You can pick up orders free at ${site.workshop.name}, ${site.workshop.lines.join(", ")}. Delivery areas, times and charges are ${NOT_CONFIRMED}.`,
        link("/legal/shipping", "Shipping & delivery"),
      );
    case "returns": {
      const policy = content.legal.return_policy?.value;
      return reply(
        `${policy ? `Returns: ${policy}` : `The return window and conditions are ${NOT_CONFIRMED}.`}\n\nDraft policy: an order can be cancelled online until it ships, and refunds go back to the original payment method. Bookings are free to cancel from the link in your confirmation email.`,
        link("/legal/refunds", "Refunds & cancellations"),
      );
    }
    case "contact":
      return reply("The team's contact details are on the contact page, or leave your details and someone will get back to you.", CONTACT);
    case "greeting":
      return reply("Hello. Pick a topic below, or type your question.");
    default: {
      await db.unansweredQuestion.create({ data: { sessionId: ctx.sessionId, question: ctx.question } });
      return reply("I don't have an answer for that. Tap “Talk to a person” below, or use the contact page.", CONTACT);
    }
  }
}

/**
 * The single list of editable values: one entry per row of data-sheets/thr-data.xlsx.
 * The export prints these rows and the import writes through them, so the two
 * can't drift apart.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- works on raw data/*.json */
import { SPEC_UNITS, SUBSYSTEMS } from "../catalogue/schema";
import { toSubsystem } from "../shop/categories";
import * as P from "./parse";

export const FILES = [
  "vehicle",
  "variants",
  "specs",
  "addons",
  "products",
  "service",
  "warranty",
  "finance",
  "faq",
  "shipping",
  "contact",
  "content",
  "confirmed",
] as const;
export type FileKey = (typeof FILES)[number];
export type Data = Record<FileKey, any>;

export const SHEETS = [
  "Specs",
  "Variants",
  "Add-ons and Accessories",
  "Parts and Products",
  "Delivery",
  "Warranty",
  "Service",
  "Finance",
  "Contact and Legal",
  "FAQs",
] as const;
export type SheetName = (typeof SHEETS)[number];

/** A value is either confirmed (on the site) or to be confirmed. */
export type Status = "TBC" | "CONFIRMED";

export type Field = {
  sheet: SheetName;
  /** Stable id; also the key in data/confirmed.json. */
  key: string;
  item: string;
  field: string;
  /** Specs sheet only. */
  variant?: string;
  unit: string;
  current: string;
  status: Status;
  /** Dropdown for the NEW VALUE cell. */
  choices?: readonly string[];
  /** Shown, but edited somewhere else. */
  infoOnly?: string;
  /** Where zod would report a problem: "<file>.json › <path>". */
  paths: string[];
  parse: P.Parser;
  set: (data: Data, value: any) => void;
};

const rupeeText = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));
const yesNoText = (b: boolean | undefined) => (b === undefined ? "" : b ? "YES" : "NO");
const numText = (n: number | null | undefined) => (n == null ? "" : String(n));
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

type Spec = Omit<Field, "status" | "paths" | "unit" | "parse"> & {
  parse?: P.Parser;
  unit?: string;
  paths?: string[];
  /** The value only drives the site internally until the team confirms it. */
  provisional?: boolean;
};

export function buildFields(d: Data): { fields: Field[] } {
  const fields: Field[] = [];

  function add({ provisional = false, ...f }: Spec) {
    const empty = f.current === "" || f.current.startsWith("TODO");
    const status: Status = d.confirmed[f.key] || (!empty && !provisional) ? "CONFIRMED" : "TBC";
    fields.push({ unit: "", parse: P.text, paths: [], ...f, status });
  }

  const variants: { slug: string; name: string }[] = d.variants.map((v: any) => ({ slug: v.slug, name: v.name }));
  const variantNames = variants.map((v) => v.name).join(", ");
  const fitsText = (slugs: string[]) => (slugs.length ? slugs.map((s) => variants.find((v) => v.slug === s)?.name ?? s).join(", ") : "none");

  // ── Specs ────────────────────────────────────────────────────────────────
  variants.forEach(({ slug, name }) => {
    for (const g of d.specs.groups) {
      for (const it of g.items) {
        const specKey = `${g.key}.${it.key}`;
        const value = d.specs.values[slug]?.values[specKey];
        add({
          sheet: "Specs",
          key: `spec|${slug}|${specKey}`,
          variant: name,
          item: g.title,
          field: it.label,
          unit: it.unit ?? "",
          current: value === null || value === undefined ? "" : String(value),
          paths: [`specs.json › values.${slug}.values.${specKey}`],
          parse: it.unit ? P.number(it.unit) : P.text,
          set: (x, v) => (x.specs.values[slug].values[specKey] = v),
        });
      }
    }
  });

  // ── Vehicle and variants ─────────────────────────────────────────────────
  const vehicleRow = (prop: "tagline" | "heroCopy" | "overview", fieldName: string) =>
    add({
      sheet: "Variants",
      key: `vehicle|${prop}`,
      item: "GT27 (all variants)",
      field: fieldName,
      current: d.vehicle[prop],
      paths: [`vehicle.json › ${prop}`],
      set: (x, v) => (x.vehicle[prop] = v),
    });
  vehicleRow("tagline", "Tagline");
  vehicleRow("heroCopy", "Home page text");
  vehicleRow("overview", "Overview text");

  d.variants.forEach((v: any, i: number) => {
    const paths = [`variants.json › ${i}`];
    const at = (x: Data) => x.variants[i];
    const base = { sheet: "Variants" as const, item: v.name, paths };
    add({ ...base, key: `variant|${v.slug}|name`, field: "Name", current: v.name, parse: P.label, set: (x, n) => (at(x).name = n) });
    add({
      ...base,
      key: `variant|${v.slug}|tagline`,
      field: "Tagline",
      current: v.tagline,
      parse: P.label,
      set: (x, n) => (at(x).tagline = n),
    });
    add({ ...base, key: `variant|${v.slug}|description`, field: "Description", current: v.description ?? "", set: (x, n) => (at(x).description = n) });
    add({
      ...base,
      key: `variant|${v.slug}|price`,
      field: "Base price",
      unit: "₹",
      current: rupeeText(v.basePricePaise),
      parse: P.rupees,
      set: (x, n) => {
        at(x).basePricePaise = n;
        at(x).priceConfirmed = n !== null;
      },
    });
    add({
      ...base,
      key: `variant|${v.slug}|gst`,
      field: "Does the price include GST?",
      current: yesNoText(v.gstIncluded),
      choices: ["YES", "NO"],
      parse: P.yesNo,
      set: (x, n) => (at(x).gstIncluded = n),
    });
    add({
      ...base,
      key: `variant|${v.slug}|features`,
      field: "Features (one per line)",
      current: v.features.join("\n"),
      parse: P.list,
      set: (x, n) => (at(x).features = n),
    });
    v.liveries.forEach((l: any, j: number) => {
      const lid = `livery:${v.slug}:${l.slug}`;
      const lat = (x: Data) => at(x).liveries[j];
      const lbase = { sheet: "Variants" as const, item: `${v.name} colour: ${l.name}`, paths };
      add({ ...lbase, key: `${lid}|name`, field: "Colour name", current: l.name, parse: P.label, set: (x, n) => (lat(x).name = n) });
      add({
        ...lbase,
        key: `${lid}|hex`,
        field: "Colour code",
        current: l.swatchHex,
        parse: P.hex,
        set: (x, n) => {
          lat(x).swatchHex = n;
          lat(x).materials.body_paint = n;
        },
      });
      add({ ...lbase, key: `${lid}|price`, field: "Extra price (0 = included)", unit: "₹", current: rupeeText(l.pricePaise), parse: P.rupees, set: (x, n) => (lat(x).pricePaise = n) });
    });
    add({
      ...base,
      key: `variant|${v.slug}|addons`,
      field: "Attachments available",
      current: v.addons.map((a: string) => d.addons.find((x: any) => x.slug === a)?.name ?? a).join(", "),
      infoOnly: "Change this on the Add-ons sheet (Fits which variants)",
      set: () => {},
    });
  });

  // ── Add-ons ──────────────────────────────────────────────────────────────
  d.addons.forEach((a: any, i: number) => {
    const entity = `addon:${a.slug}`;
    const at = (x: Data) => x.addons[i];
    const base = { sheet: "Add-ons and Accessories" as const, item: a.name, paths: [`addons.json › ${i}`] };
    add({ ...base, key: `${entity}|name`, field: "Name", current: a.name, parse: P.label, set: (x, n) => (at(x).name = n) });
    add({ ...base, key: `${entity}|description`, field: "Description", current: a.description, set: (x, n) => (at(x).description = n) });
    add({ ...base, key: `${entity}|price`, field: "Price", unit: "₹", current: rupeeText(a.pricePaise), parse: P.rupees, set: (x, n) => (at(x).pricePaise = n) });
    add({
      ...base,
      key: `${entity}|fits`,
      field: `Fits which variants (${variantNames})`,
      current: fitsText(a.fits),
      paths: [`addons.json › ${i}`, ...d.variants.map((_: unknown, j: number) => `variants.json › ${j}.addons`), `addons.json › ${a.slug}`],
      parse: P.variantList(variants),
      // Both files list the link, so keep them in step.
      set: (x, slugs: string[]) => {
        at(x).fits = slugs;
        for (const v of x.variants) {
          const has = v.addons.includes(a.slug);
          if (slugs.includes(v.slug) && !has) v.addons.push(a.slug);
          if (!slugs.includes(v.slug) && has) v.addons = v.addons.filter((s: string) => s !== a.slug);
        }
      },
    });
    add({ ...base, key: `${entity}|stock`, field: "Stock (only if tracked)", current: numText(a.stock), parse: P.number(null, { integer: true }), set: (x, n) => (at(x).stock = n) });
  });

  // ── Parts and products ───────────────────────────────────────────────────
  d.products.forEach((p: any, i: number) => {
    const entity = `product:${p.slug}`;
    const at = (x: Data) => x.products[i];
    const base = { sheet: "Parts and Products" as const, item: p.name, paths: [`products.json › ${i}`] };
    const row = (prop: string, fieldName: string, current: string, extra: Partial<Spec> = {}) =>
      add({ ...base, key: `${entity}|${prop}`, field: fieldName, current, set: (x, n) => (at(x)[prop] = n), ...extra });
    row("name", "Name", p.name, { parse: P.label, set: (x, n) => (at(x).name = n) });
    row("sku", "SKU", p.sku);
    row("partNumber", "Part number", p.partNumber);
    row("description", "Description", p.description);
    row("subsystem", "Category", p.subsystem, { choices: SUBSYSTEMS, parse: (raw) => toSubsystem(String(P.text(raw)), d.products.map((x: any) => x.subsystem)) });
    row("pricePaise", "Price", rupeeText(p.pricePaise), { unit: "₹", parse: P.rupees });
    row("stock", "Stock", numText(p.stock), { parse: P.number(null, { integer: true }), infoOnly: 'Set stock on the GT27 Catalogue "Components" sheet' });
    row("preorder", "Pre-order mode", p.preorder, { choices: ["NONE", "PAY_NOW", "PAY_ON_CONFIRM"], parse: P.oneOf(["NONE", "PAY_NOW", "PAY_ON_CONFIRM"]) });
    row("leadTimeDays", 'Lead time (or "none")', numText(p.leadTimeDays), { unit: "days", parse: P.orNull("none", P.number("days", { integer: true })) });
    row("fits", `Fits which variants (${variantNames}, or "none")`, fitsText(p.fits), { parse: P.variantList(variants) });
    row("specs", 'Part details ("Label: value; …")', p.specs.map((x: any) => `${x.label}: ${x.value}${x.unit ? ` ${x.unit}` : ""}`).join("; "), {
      parse: P.productSpecs(SPEC_UNITS),
    });
    row("shippingWeightGrams", "Shipping weight", numText(p.shippingWeightGrams), { unit: "g", parse: P.number("g", { integer: true }) });
    row("visible", "Visible in the shop?", yesNoText(p.visible ?? true), { choices: ["YES", "NO"], parse: P.yesNo });
  });

  // ── Delivery ─────────────────────────────────────────────────────────────
  const sh = d.shipping;
  const ship = { sheet: "Delivery" as const };
  add({ ...ship, key: "shipping|dispatchDays", item: "Dispatch", field: "Working days before an order leaves", unit: "days", current: numText(sh.dispatchDays), paths: ["shipping.json › dispatchDays"], parse: P.number("days", { integer: true }), set: (x, n) => (x.shipping.dispatchDays = n) });
  add({ ...ship, key: "shipping|pickupNote", item: "Workshop pickup", field: "Pickup note", current: sh.pickup.note, paths: ["shipping.json › pickup"], set: (x, n) => (x.shipping.pickup.note = n) });
  sh.zones.forEach((z: any, i: number) => {
    const paths = [`shipping.json › zones.${i}`];
    add({ ...ship, key: `shipping|${z.name}|fee`, item: z.name, field: "Delivery fee", unit: "₹", current: rupeeText(z.feePaise), paths, parse: P.rupees, set: (x, n) => (x.shipping.zones[i].feePaise = n) });
    add({ ...ship, key: `shipping|${z.name}|days`, item: z.name, field: "Transit time (min-max)", unit: "days", current: z.days?.join("-") ?? "", paths, parse: P.dayRange, set: (x, n) => (x.shipping.zones[i].days = n) });
  });

  // ── Warranty ─────────────────────────────────────────────────────────────
  d.warranty.forEach((w: any, i: number) => {
    const entity = `warranty:${w.component}`;
    const at = (x: Data) => x.warranty[i];
    const row = (prop: string, fieldName: string, current: string, parse: P.Parser, unit = "") =>
      add({ sheet: "Warranty", key: `${entity}|${prop}`, item: w.title, field: fieldName, unit, current, paths: [`warranty.json › ${i}`], parse, set: (x, n) => (at(x)[prop] = n) });
    row("months", "Warranty period", numText(w.months), P.number("months", { integer: true }), "months");
    row("hourLimit", 'Hour limit (or "none")', numText(w.hourLimit), P.orNull("none", P.number("h", { integer: true })), "h");
    row("kmLimit", 'Distance limit (or "none")', numText(w.kmLimit), P.orNull("none", P.number("km", { integer: true })), "km");
    row("coverage", "What is covered", w.coverage, P.text);
    row("exclusions", "What is excluded (one per line)", w.exclusions.join("\n"), P.list);
  });
  add({ sheet: "Warranty", key: "content|warrantyClaimProcess", item: "All components", field: "Claim process", current: d.content.warrantyClaimProcess, paths: ["content.json › warrantyClaimProcess"], set: (x, n) => (x.content.warrantyClaimProcess = n) });

  // ── Service ──────────────────────────────────────────────────────────────
  d.service.serviceTypes.forEach((s: any, i: number) => {
    const entity = `service:${s.slug}`;
    const at = (x: Data) => x.service.serviceTypes[i];
    const row = (prop: string, fieldName: string, current: string, extra: Partial<Spec> = {}) =>
      add({ sheet: "Service", key: `${entity}|${prop}`, item: s.name, field: fieldName, current, paths: [`service.json › serviceTypes.${i}`], set: (x, n) => (at(x)[prop] = n), ...extra });
    row("name", "Service name", s.name, { parse: P.label, set: (x, n) => (at(x).name = n) });
    row("description", "Description", s.description);
    row("durationMinutes", "Duration", numText(s.durationMinutes), { unit: "min", parse: P.number("min", { integer: true }) });
    row("pricePaise", 'Price (or "on inspection")', s.pricePaise == null ? "on inspection" : rupeeText(s.pricePaise), { unit: "₹", parse: P.orNull("on inspection", P.rupees) });
    row("warrantyEligible", "Can be done under warranty?", yesNoText(s.warrantyEligible), { choices: ["YES", "NO"], parse: P.yesNo });
  });
  d.service.locations.forEach((l: any, i: number) => {
    const entity = `location:${l.slug}`;
    const at = (x: Data) => x.service.locations[i];
    const row = (id: string, fieldName: string, current: string, parse: P.Parser, set: (x: Data, n: any) => void, extra: Partial<Spec> = {}) =>
      add({ sheet: "Service", key: `${entity}|${id}`, item: l.name, field: fieldName, current, provisional: true, paths: [`service.json › locations.${i}`], parse, set, ...extra });
    DAYS.forEach((day, n) =>
      row(`hours.${day}`, `${DAY_NAMES[n]} hours (or "closed")`, l.hours[day].map((r: string[]) => r.join("-")).join(", ") || "closed", P.hours, (x, v) => (at(x).hours[day] = v)),
    );
    row("slotMinutes", "Booking slot length (15, 20, 30, 45 or 60)", numText(l.slotMinutes), P.number("min", { integer: true }), (x, n) => (at(x).slotMinutes = n), { unit: "min" });
    row("minNoticeHours", "Minimum notice to book", numText(l.minNoticeHours), P.number("h", { integer: true }), (x, n) => (at(x).minNoticeHours = n), { unit: "h" });
    row("maxAdvanceDays", "How far ahead people can book", numText(l.maxAdvanceDays), P.number("days", { integer: true }), (x, n) => (at(x).maxAdvanceDays = n), { unit: "days" });
    l.resources.forEach((r: any, j: number) =>
      row(`capacity.${r.kind}`, r.kind === "TEST_RIDE" ? "Test rides at the same time" : "Service bays", numText(r.capacity), P.number(null, { integer: true }), (x, n) => (at(x).resources[j].capacity = n)),
    );
    row(
      "blackouts",
      'Holidays ("YYYY-MM-DD reason", one per line, or "none")',
      l.blackouts.map((b: any) => `${b.startsOn}${b.endsOn === b.startsOn ? "" : `..${b.endsOn}`} ${b.reason}`).join("\n"),
      P.holidays,
      (x, n) => (at(x).blackouts = n),
    );
  });
  add({ sheet: "Service", key: "testRide|durationMinutes", item: "Test ride", field: "Duration", unit: "min", current: numText(d.service.testRide.durationMinutes), provisional: true, paths: ["service.json › testRide"], parse: P.number("min", { integer: true }), set: (x, n) => (x.service.testRide.durationMinutes = n) });

  // ── Finance ──────────────────────────────────────────────────────────────
  d.finance.forEach((f: any, i: number) => {
    const entity = `finance:${f.slug}`;
    const at = (x: Data) => x.finance[i];
    const row = (prop: string, fieldName: string, current: string, extra: Partial<Spec> = {}) =>
      add({ sheet: "Finance", key: `${entity}|${prop}`, item: f.name, field: fieldName, current, paths: [`finance.json › ${i}`], set: (x, n) => (at(x)[prop] = n), ...extra });
    row("name", "Option name", f.name, { parse: P.label, set: (x, n) => (at(x).name = n) });
    row("summary", "Summary", f.summary);
    row("eligibility", "Eligibility (one per line)", f.eligibility.join("\n"), { parse: P.list });
    row("documents", "Documents needed (one per line)", f.documents.join("\n"), { parse: P.list });
    if (f.kind === "PAY_IN_FULL") return;
    const pct = (bps: number | null) => (bps == null ? "" : String(bps / 100));
    row("rateMinBps", "Lowest interest rate per year", pct(f.rateMinBps), { unit: "%", parse: P.percentToBps });
    row("rateMaxBps", "Highest interest rate per year", pct(f.rateMaxBps), { unit: "%", parse: P.percentToBps });
    row("tenuresMonths", "Tenures offered (e.g. 12, 24, 36)", f.tenuresMonths.join(", "), { unit: "months", parse: P.numberList });
    row("minDownPct", "Minimum down payment", numText(f.minDownPct), { unit: "%", parse: P.number("%", { integer: true }) });
    row("processingFee", "Processing fee (as it should read)", f.processingFee ?? "", {});
    // Unconfirmed names never leave the data folder, and typing one here with Confirmed = YES is the confirmation.
    row("partners", "Lenders confirmed in writing (one per line, or \"none\")", f.partners.filter((p: any) => p.confirmed).map((p: any) => p.name).join("\n"), {
      parse: P.list,
      set: (x, names: string[]) => (at(x).partners = names.map((name) => ({ name, confirmed: true }))),
    });
  });
  add({ sheet: "Finance", key: "content|emiDisclaimer", item: "All options", field: "EMI disclaimer", current: d.content.emiDisclaimer, paths: ["content.json › emiDisclaimer"], set: (x, n) => (x.content.emiDisclaimer = n) });

  // ── Contact and legal ────────────────────────────────────────────────────
  const c = d.contact;
  const contact = (key: string, fieldName: string, current: string | null, set: (x: Data, n: any) => void, extra: Partial<Spec> = {}) =>
    add({ sheet: "Contact and Legal", key: `contact|${key}`, item: "Contact", field: fieldName, current: current ?? "", paths: [`contact.json › ${key}`], set, ...extra });
  contact("email", "Team email", c.email, (x, n) => {
    x.contact.email = n;
    x.contact.emailConfirmed = true;
  }, { provisional: !c.emailConfirmed });
  contact("phone", "Phone (+91…)", c.phone, (x, n) => (x.contact.phone = n), { parse: (raw) => String(P.text(raw)).replace(/[\s-]/g, "") });
  contact("whatsapp", "WhatsApp (digits only, 91…)", c.whatsapp, (x, n) => (x.contact.whatsapp = n), { parse: (raw) => String(P.text(raw)).replace(/[\s+-]/g, "") });
  contact("workshop.name", "Workshop name", c.workshop.name, (x, n) => (x.contact.workshop.name = n));
  contact("workshop.lines", "Address (one line per row)", c.workshop.lines.join("\n"), (x, n) => (x.contact.workshop.lines = n), { parse: P.list });
  contact("workshop.mapUrl", "Google Maps link", c.workshop.mapUrl, (x, n) => (x.contact.workshop.mapUrl = n));
  for (const [k, name] of [["instagram", "Instagram"], ["linkedin", "LinkedIn"], ["youtube", "YouTube"]] as const)
    contact(`social.${k}`, `${name} link`, c.social[k], (x, n) => (x.contact.social[k] = n));
  for (const [k, entry] of Object.entries<{ todo: string; value: string | null }>(d.content.legal)) {
    add({
      sheet: "Contact and Legal",
      key: `legal|${k}`,
      item: k.startsWith("grievance") ? "Grievance contact" : "Legal pages",
      field: entry.todo,
      current: entry.value ?? "",
      paths: [`content.json › legal.${k}`],
      set: (x, n) => (x.content.legal[k].value = n),
    });
  }

  // ── FAQs ─────────────────────────────────────────────────────────────────
  d.faq.forEach((f: any, i: number) => {
    const entity = `faq:${f.slug}`;
    const at = (x: Data) => x.faq[i];
    const base = { sheet: "FAQs" as const, item: f.category, paths: [`faq.json › ${i}`] };
    add({ ...base, key: `${entity}|question`, field: "Question", current: f.question, set: (x, n) => (at(x).question = n) });
    add({ ...base, key: `${entity}|answer`, field: "Answer", current: f.answer, set: (x, n) => (at(x).answer = n) });
  });

  return { fields };
}

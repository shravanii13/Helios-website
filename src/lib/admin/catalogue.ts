import "server-only";
import { z } from "zod";
import { ActionError, str } from "@/lib/admin/action";
import {
  addonsSchema,
  faqSchema,
  financeSchema,
  productsSchema,
  serviceSchema,
  specsSchema,
  SUBSYSTEMS,
  variantsSchema,
  warrantySchema,
  WARRANTY_COMPONENTS,
} from "@/lib/catalogue/schema";
import { subsystemLabel } from "@/lib/shop/categories";
import { db } from "@/lib/db";
import { parseRupeesToPaise } from "@/lib/money";

/**
 * Catalogue editing. Every save is checked with the same zod schema the seed
 * uses for data/*.json, so all limits hold here too. Rows are switched off, never deleted: bookings and orders point at them.
 */

export type FieldDef = {
  name: string;
  label: string;
  kind: "text" | "area" | "number" | "select" | "check" | "multi";
  options?: (readonly [string, string])[];
  hint?: string;
  rows?: number;
  value: string | boolean | string[];
};

export type Row = { id: string; label: string; detail: string; active: boolean | null };
export type Saved = { id: string; name: string; diff: object };

export type CatalogueResource = {
  title: string;
  entity: string;
  canCreate: boolean;
  list: () => Promise<Row[]>;
  /** null = not found. id null = a blank form. */
  form: (id: string | null) => Promise<FieldDef[] | null>;
  save: (id: string | null, fd: FormData) => Promise<Saved>;
  setActive?: (id: string, active: boolean) => Promise<boolean>;
};

// ── Field builders and parsers ───────────────────────────────────────────────

const text = (name: string, label: string, value: unknown, extra: Partial<FieldDef> = {}): FieldDef => ({ name, label, kind: "text", value: value === null || value === undefined ? "" : String(value), ...extra });
const area = (name: string, label: string, value: unknown, extra: Partial<FieldDef> = {}) => text(name, label, value, { kind: "area", ...extra });
const num = (name: string, label: string, value: unknown, extra: Partial<FieldDef> = {}) => text(name, label, value, { kind: "number", ...extra });
const check = (name: string, label: string, value: boolean): FieldDef => ({ name, label, kind: "check", value });
const select = (name: string, label: string, value: string, options: (readonly [string, string])[]): FieldDef => ({ name, label, kind: "select", value, options });
const multi = (name: string, label: string, value: string[], options: (readonly [string, string])[]): FieldDef => ({ name, label, kind: "multi", value, options });
const lines = (name: string, label: string, value: string[], hint = "One per line.") => area(name, label, value.join("\n"), { hint });
const json = (name: string, label: string, value: unknown, hint: string) => area(name, label, JSON.stringify(value, null, 2), { hint, rows: 8 });
const rupees = (name: string, label: string, paise: number | null, hint?: string) => text(name, label, paise === null ? "" : paise / 100, { hint });

const list = (fd: FormData, k: string) => str(fd, k).split("\n").map((s) => s.trim()).filter(Boolean);
const on = (fd: FormData, k: string) => fd.get(k) === "on";
const orNull = (fd: FormData, k: string) => str(fd, k) || null;
/** "" → null. Anything else must be a number, so a typo is reported and not silently cleared. */
function numberOrNull(fd: FormData, k: string) {
  const s = str(fd, k);
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new ActionError(`${k}: enter a number.`);
  return n;
}
function money(fd: FormData, k: string) {
  const s = str(fd, k);
  if (!s) return null;
  const p = parseRupeesToPaise(s);
  if (p === null) throw new ActionError(`${k}: enter rupees, for example 1500 or 1500.50.`);
  return p;
}
function parseJson(fd: FormData, k: string): unknown {
  try {
    return JSON.parse(str(fd, k) || "[]");
  } catch {
    throw new ActionError(`${k}: that isn't valid JSON.`);
  }
}
const sortOf = (fd: FormData) => z.coerce.number().int().min(0).max(10_000).parse(str(fd, "sort") || "0");

const variantOptions = async () => (await db.variant.findMany({ orderBy: { sort: "asc" } })).map((v) => [v.slug, v.name] as const);
async function variantIds(slugs: string[]) {
  const rows = await db.variant.findMany({ where: { slug: { in: slugs } }, select: { id: true } });
  if (rows.length !== slugs.length) throw new ActionError("One of the chosen variants no longer exists.");
  return rows.map((r) => r.id);
}

/** New rows may set a slug; after that it's fixed, because links and records use it. */
const slugField = (value: string, isNew: boolean): FieldDef => text("slug", isNew ? "Slug (web address; can't be changed later)" : "Slug (fixed)", value);
const slugOf = (fd: FormData, existing: { slug: string } | null) => existing?.slug ?? str(fd, "slug");

// ── Resources ────────────────────────────────────────────────────────────────

const variants: CatalogueResource = {
  title: "Variants",
  entity: "Variant",
  canCreate: true,
  list: async () => (await db.variant.findMany({ orderBy: [{ active: "desc" }, { sort: "asc" }] })).map((v) => ({ id: v.id, label: v.name, detail: v.tagline, active: v.active })),
  async form(id) {
    const v = id ? await db.variant.findUnique({ where: { id }, include: { liveries: { where: { active: true }, orderBy: { sort: "asc" } }, addons: { include: { addon: true } } } }) : null;
    if (id && !v) return null;
    const addons = await db.addon.findMany({ orderBy: { sort: "asc" } });
    return [
      slugField(v?.slug ?? "", !v),
      text("name", "Name", v?.name),
      text("tagline", "Tagline", v?.tagline),
      rupees("basePrice", "Base price (₹)", v?.basePricePaise ?? null, "Empty = price on request."),
      check("priceConfirmed", "The team has confirmed this price", v?.priceConfirmed ?? false),
      lines("headlineSpecs", "Four headline specs", v?.headlineSpecKeys ?? [], "One group.item key per line, e.g. powertrain.peak_power."),
      lines("features", "Features", v?.features ?? []),
      text("heroImage", "Hero image path", v?.heroImage),
      multi("addons", "Add-ons offered", v?.addons.map((f) => f.addon.slug) ?? [], addons.map((a) => [a.slug, a.name] as const)),
      json("liveries", "Liveries (JSON)", (v?.liveries ?? []).map(({ slug, name, swatchHex, materials, pricePaise }) => ({ slug, name, swatchHex, materials, pricePaise })), 'A list of { "slug", "name", "swatchHex", "materials": {}, "pricePaise" (100 = ₹1) }. [] = colours to be confirmed.'),
      num("sort", "Order", v?.sort ?? 0),
    ];
  },
  async save(id, fd) {
    const existing = id ? await db.variant.findUnique({ where: { id }, include: { specGroups: { include: { items: true } } } }) : null;
    if (id && !existing) throw new ActionError("That variant doesn't exist.");
    const d = variantsSchema.element.parse({
      slug: slugOf(fd, existing),
      name: str(fd, "name"),
      tagline: str(fd, "tagline"),
      basePricePaise: money(fd, "basePrice"),
      priceConfirmed: on(fd, "priceConfirmed"),
      headlineSpecs: list(fd, "headlineSpecs").map((specKey) => ({ specKey })),
      features: list(fd, "features"),
      heroImage: orNull(fd, "heroImage"),
      addons: fd.getAll("addons").map(String),
      liveries: parseJson(fd, "liveries"),
    });
    if (new Set(d.liveries.map((l) => l.slug)).size !== d.liveries.length) throw new ActionError("Two liveries have the same slug.");
    // A new variant starts with the same spec sheet layout as the others, every value blank (TBC).
    const template = existing ?? (await db.variant.findFirst({ orderBy: { sort: "asc" }, include: { specGroups: { include: { items: true } } } }));
    const keys = new Set(template?.specGroups.flatMap((g) => g.items.map((i) => `${g.key}.${i.key}`)) ?? []);
    const unknown = d.headlineSpecs.filter((h) => !keys.has(h.specKey)).map((h) => h.specKey);
    if (unknown.length) throw new ActionError(`Headline specs not on the spec sheet: ${unknown.join(", ")}`);
    const addons = await db.addon.findMany({ where: { slug: { in: d.addons } }, select: { id: true } });
    if (addons.length !== d.addons.length) throw new ActionError("One of the chosen add-ons no longer exists.");
    const vehicle = await db.vehicle.findFirstOrThrow();

    const data = { name: d.name, tagline: d.tagline, basePricePaise: d.basePricePaise, priceConfirmed: d.priceConfirmed, headlineSpecKeys: d.headlineSpecs.map((h) => h.specKey), features: d.features, heroImage: d.heroImage, sort: sortOf(fd) };
    const row = await db.$transaction(async (tx) => {
      const row = existing
        ? await tx.variant.update({ where: { id: existing.id }, data })
        : await tx.variant.create({
            data: {
              ...data,
              slug: d.slug,
              vehicleId: vehicle.id,
              specGroups: {
                create: (template?.specGroups ?? []).map((g) => ({ key: g.key, title: g.title, sort: g.sort, items: { create: g.items.map((i) => ({ key: i.key, label: i.label, unit: i.unit, note: i.note, sort: i.sort, value: null })) } })),
              },
            },
          });
      await tx.livery.deleteMany({ where: { variantId: row.id, OR: [{ active: true }, { slug: { in: d.liveries.map((l) => l.slug) } }] } });
      await tx.livery.createMany({ data: d.liveries.map((l, i) => ({ ...l, sort: i, variantId: row.id })) });
      await tx.addonFit.deleteMany({ where: { variantId: row.id } });
      await tx.addonFit.createMany({ data: addons.map((a) => ({ variantId: row.id, addonId: a.id })) });
      return row;
    });
    return { id: row.id, name: row.name, diff: d };
  },
  setActive: async (id, active) => (await db.variant.updateMany({ where: { id }, data: { active } })).count === 1,
};

const specs: CatalogueResource = {
  title: "Spec sheets",
  entity: "Variant",
  canCreate: false,
  list: async () => (await db.variant.findMany({ orderBy: [{ active: "desc" }, { sort: "asc" }] })).map((v) => ({ id: v.id, label: v.name, detail: "Spec values", active: null })),
  async form(id) {
    if (!id) return null;
    const v = await db.variant.findUnique({ where: { id }, include: { specGroups: { orderBy: { sort: "asc" }, include: { items: { orderBy: { sort: "asc" } } } } } });
    if (!v) return null;
    return [
      ...v.specGroups.flatMap((g) => g.items.map((i) => text(`spec_${g.key}.${i.key}`, `${g.title}: ${i.label}${i.unit ? ` (${i.unit})` : ""}`, i.value, { hint: "Confirmed values only. Empty = TBC." }))),
    ];
  },
  async save(id, fd) {
    const v = id ? await db.variant.findUnique({ where: { id }, include: { specGroups: { include: { items: true } } } }) : null;
    if (!v) throw new ActionError("That variant doesn't exist.");
    const items = v.specGroups.flatMap((g) => g.items.map((i) => ({ id: i.id, key: `${g.key}.${i.key}`, before: i.value })));
    const entry = specsSchema.shape.values.parse({ [v.slug]: { values: Object.fromEntries(items.map((i) => [i.key, str(fd, `spec_${i.key}`) || null])) } })[v.slug];
    await db.$transaction(
      items.map((i) => {
        const value = entry.values[i.key] === null ? null : String(entry.values[i.key]);
        return db.specItem.update({ where: { id: i.id }, data: { value } });
      }),
    );
    const changed = Object.fromEntries(items.filter((i) => i.before !== entry.values[i.key]).map((i) => [i.key, { from: i.before, to: entry.values[i.key] }]));
    return { id: v.id, name: v.name, diff: { changed } };
  },
};

const addons: CatalogueResource = {
  title: "Add-ons",
  entity: "Addon",
  canCreate: true,
  list: async () => (await db.addon.findMany({ orderBy: { sort: "asc" } })).map((a) => ({ id: a.id, label: a.name, detail: a.pricePaise === null ? "Price TBC" : `₹${a.pricePaise / 100}`, active: a.active })),
  async form(id) {
    const a = id ? await db.addon.findUnique({ where: { id }, include: { fits: { include: { variant: true } } } }) : null;
    if (id && !a) return null;
    return [
      slugField(a?.slug ?? "", !a),
      text("name", "Name", a?.name),
      area("description", "Description", a?.description),
      rupees("price", "Price (₹)", a?.pricePaise ?? null),
      multi("fits", "Fits variants", a?.fits.map((f) => f.variant.slug) ?? [], await variantOptions()),
      num("sort", "Order", a?.sort ?? 0),
    ];
  },
  async save(id, fd) {
    const existing = id ? await db.addon.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new ActionError("That add-on doesn't exist.");
    const d = addonsSchema.element.parse({ slug: slugOf(fd, existing), name: str(fd, "name"), description: str(fd, "description"), pricePaise: money(fd, "price"), fits: fd.getAll("fits").map(String) });
    const ids = await variantIds(d.fits);
    const data = { name: d.name, description: d.description, pricePaise: d.pricePaise, sort: sortOf(fd) };
    const row = await db.$transaction(async (tx) => {
      const row = existing ? await tx.addon.update({ where: { id: existing.id }, data }) : await tx.addon.create({ data: { ...data, slug: d.slug } });
      await tx.addonFit.deleteMany({ where: { addonId: row.id } });
      await tx.addonFit.createMany({ data: ids.map((variantId) => ({ addonId: row.id, variantId })) });
      return row;
    });
    return { id: row.id, name: row.name, diff: d };
  },
  setActive: async (id, active) => (await db.addon.updateMany({ where: { id }, data: { active } })).count === 1,
};

const products: CatalogueResource = {
  title: "Products",
  entity: "Product",
  canCreate: true,
  list: async () =>
    (await db.product.findMany({ orderBy: { name: "asc" } })).map((p) => ({ id: p.id, label: p.name, detail: `${p.partNumber} · ${p.pricePaise === null ? "Price TBC" : `₹${p.pricePaise / 100}`} · stock ${p.stock}`, active: p.active })),
  async form(id) {
    const p = id ? await db.product.findUnique({ where: { id }, include: { fits: { include: { variant: true } } } }) : null;
    if (id && !p) return null;
    return [
      slugField(p?.slug ?? "", !p),
      text("sku", "SKU", p?.sku),
      text("partNumber", "Part number", p?.partNumber),
      text("name", "Name", p?.name),
      area("description", "Description", p?.description),
      select("subsystem", "Category", p?.subsystem ?? "MERCHANDISE", [...new Set([...SUBSYSTEMS, ...(p ? [p.subsystem] : [])])].map((s) => [s, subsystemLabel(s)] as const)),
      rupees("price", "Price (₹)", p?.pricePaise ?? null, "Empty = price TBC."),
      num("stock", "Stock", p?.stock ?? 0),
      text("stockWas", "", p?.stock ?? "", { kind: "text" }),
      num("leadTimeDays", "Lead time (days)", p?.leadTimeDays, { hint: "Needed for pre-order parts." }),
      select("preorder", "Pre-order", p?.preorder ?? "NONE", [["NONE", "No"], ["PAY_NOW", "Pay now"], ["PAY_ON_CONFIRM", "Pay after we confirm"]]),
      multi("fits", "Fits variants", p?.fits.map((f) => f.variant.slug) ?? [], await variantOptions()),
      json("images", "Images (JSON)", p?.images ?? [], 'A list of { "src": "/…", "alt": "…" }.'),
      json("specs", "Specs (JSON)", p?.specs ?? [], 'A list of { "label", "value", "unit" or null }.'),
    ];
  },
  async save(id, fd) {
    const existing = id ? await db.product.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new ActionError("That product doesn't exist.");
    const d = productsSchema.element.parse({
      slug: slugOf(fd, existing),
      sku: str(fd, "sku"),
      partNumber: str(fd, "partNumber"),
      name: str(fd, "name"),
      description: str(fd, "description"),
      subsystem: str(fd, "subsystem"),
      pricePaise: money(fd, "price"),
      stock: numberOrNull(fd, "stock"),
      leadTimeDays: numberOrNull(fd, "leadTimeDays"),
      preorder: str(fd, "preorder"),
      fits: fd.getAll("fits").map(String),
      images: parseJson(fd, "images"),
      specs: parseJson(fd, "specs"),
    });
    const ids = await variantIds(d.fits);
    const { fits, slug, stock, ...data } = d;
    void fits;
    const row = await db.$transaction(async (tx) => {
      let row;
      if (existing) {
        const stockWas = Number(str(fd, "stockWas"));
        // Stock moves when people order. Only write it if it was edited, and only over the number the editor saw.
        if (stock !== stockWas) {
          const res = await tx.product.updateMany({ where: { id: existing.id, stock: stockWas }, data: { stock } });
          if (!res.count) throw new ActionError("Stock changed while you were editing (someone ordered). Reload the page and set it again.");
        }
        row = await tx.product.update({ where: { id: existing.id }, data });
      } else {
        row = await tx.product.create({ data: { ...data, slug, stock } });
      }
      await tx.productFit.deleteMany({ where: { productId: row.id } });
      await tx.productFit.createMany({ data: ids.map((variantId) => ({ productId: row.id, variantId })) });
      return row;
    });
    return { id: row.id, name: row.name, diff: d };
  },
  setActive: async (id, active) => (await db.product.updateMany({ where: { id }, data: { active } })).count === 1,
};

const serviceTypes: CatalogueResource = {
  title: "Service types",
  entity: "ServiceType",
  canCreate: true,
  list: async () => (await db.serviceType.findMany({ orderBy: { sort: "asc" } })).map((s) => ({ id: s.id, label: s.name, detail: `${s.durationMinutes} min`, active: s.active })),
  async form(id) {
    const s = id ? await db.serviceType.findUnique({ where: { id } }) : null;
    if (id && !s) return null;
    return [
      slugField(s?.slug ?? "", !s),
      text("name", "Name", s?.name),
      area("description", "Description", s?.description),
      num("durationMinutes", "Duration (minutes)", s?.durationMinutes),
      rupees("price", "Price (₹)", s?.pricePaise ?? null, "Empty = on inspection."),
      check("warrantyEligible", "Can be covered by warranty", s?.warrantyEligible ?? false),
      num("sort", "Order", s?.sort ?? 0),
    ];
  },
  async save(id, fd) {
    const existing = id ? await db.serviceType.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new ActionError("That service type doesn't exist.");
    const d = serviceSchema.shape.serviceTypes.element.parse({
      slug: slugOf(fd, existing),
      name: str(fd, "name"),
      description: str(fd, "description"),
      durationMinutes: numberOrNull(fd, "durationMinutes"),
      pricePaise: money(fd, "price"),
      warrantyEligible: on(fd, "warrantyEligible"),
    });
    const data = { ...d, sort: sortOf(fd) };
    const row = existing ? await db.serviceType.update({ where: { id: existing.id }, data }) : await db.serviceType.create({ data });
    return { id: row.id, name: row.name, diff: d };
  },
  setActive: async (id, active) => (await db.serviceType.updateMany({ where: { id }, data: { active } })).count === 1,
};

const warranty: CatalogueResource = {
  title: "Warranty terms",
  entity: "WarrantyTerm",
  canCreate: true,
  list: async () => (await db.warrantyTerm.findMany({ orderBy: { component: "asc" } })).map((w) => ({ id: w.id, label: w.title, detail: w.months === null ? "No term set" : `${w.months} months`, active: null })),
  async form(id) {
    const w = id ? await db.warrantyTerm.findUnique({ where: { id } }) : null;
    if (id && !w) return null;
    const used = new Set((await db.warrantyTerm.findMany({ select: { component: true } })).map((x) => x.component));
    const choices = w ? [w.component] : WARRANTY_COMPONENTS.filter((c) => !used.has(c));
    return [
      select("component", "Component", w?.component ?? choices[0] ?? "", choices.map((c) => [c, c.replace(/_/g, " ").toLowerCase()] as const)),
      text("title", "Title", w?.title),
      num("months", "Months", w?.months, { hint: "Empty = not stated." }),
      num("kmLimit", "Kilometre limit", w?.kmLimit, { hint: "Empty = none." }),
      num("hourLimit", "Hour limit", w?.hourLimit, { hint: "Empty = none." }),
      area("coverage", "What's covered", w?.coverage),
      lines("exclusions", "Exclusions", w?.exclusions ?? []),
    ];
  },
  async save(id, fd) {
    const existing = id ? await db.warrantyTerm.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new ActionError("Those terms don't exist.");
    const d = warrantySchema.element.parse({
      component: existing?.component ?? str(fd, "component"),
      title: str(fd, "title"),
      months: numberOrNull(fd, "months"),
      kmLimit: numberOrNull(fd, "kmLimit"),
      hourLimit: numberOrNull(fd, "hourLimit"),
      coverage: str(fd, "coverage"),
      exclusions: list(fd, "exclusions"),
    });
    const row = existing ? await db.warrantyTerm.update({ where: { id: existing.id }, data: d }) : await db.warrantyTerm.create({ data: d });
    return { id: row.id, name: row.title, diff: d };
  },
};

/** "9.5" (percent) → 950 basis points. */
const bps = (fd: FormData, k: string) => {
  const n = numberOrNull(fd, k);
  return n === null ? null : Math.round(n * 100);
};

const finance: CatalogueResource = {
  title: "Finance options",
  entity: "FinanceOption",
  canCreate: true,
  list: async () => (await db.financeOption.findMany({ orderBy: { sort: "asc" } })).map((f) => ({ id: f.id, label: f.name, detail: f.kind.replace(/_/g, " ").toLowerCase(), active: f.active })),
  async form(id) {
    const f = id ? await db.financeOption.findUnique({ where: { id } }) : null;
    if (id && !f) return null;
    return [
      slugField(f?.slug ?? "", !f),
      select("kind", "Type", f?.kind ?? "LOAN", [["LOAN", "Loan"], ["EMI", "EMI"], ["PAY_IN_FULL", "Pay in full"], ["OTHER", "Other"]]),
      text("name", "Name", f?.name),
      area("summary", "Summary", f?.summary),
      lines("eligibility", "Eligibility", f?.eligibility ?? []),
      lines("documents", "Documents", f?.documents ?? [], "Listed for the customer only. Never collected."),
      num("rateMin", "Lowest rate (% a year)", f?.rateMinBps == null ? "" : f.rateMinBps / 100),
      num("rateMax", "Highest rate (% a year)", f?.rateMaxBps == null ? "" : f.rateMaxBps / 100),
      text("tenures", "Tenures (months, comma separated)", f?.tenuresMonths.join(", ")),
      num("minDownPct", "Minimum down payment (%)", f?.minDownPct),
      json("partners", "Partners (JSON)", f?.partners ?? [], 'A list of { "name", "confirmed" }. A name is shown to customers only when confirmed is true. Set it only with a written agreement.'),
      num("sort", "Order", f?.sort ?? 0),
    ];
  },
  async save(id, fd) {
    const existing = id ? await db.financeOption.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new ActionError("That finance option doesn't exist.");
    const d = financeSchema.element.parse({
      slug: slugOf(fd, existing),
      kind: str(fd, "kind"),
      name: str(fd, "name"),
      summary: str(fd, "summary"),
      eligibility: list(fd, "eligibility"),
      documents: list(fd, "documents"),
      rateMinBps: bps(fd, "rateMin"),
      rateMaxBps: bps(fd, "rateMax"),
      tenuresMonths: str(fd, "tenures").split(",").map((s) => s.trim()).filter(Boolean).map(Number),
      minDownPct: numberOrNull(fd, "minDownPct"),
      partners: parseJson(fd, "partners"),
    });
    const data = { ...d, sort: sortOf(fd) };
    const row = existing ? await db.financeOption.update({ where: { id: existing.id }, data }) : await db.financeOption.create({ data });
    return { id: row.id, name: row.name, diff: d };
  },
  setActive: async (id, active) => (await db.financeOption.updateMany({ where: { id }, data: { active } })).count === 1,
};

const faq: CatalogueResource = {
  title: "FAQs",
  entity: "Faq",
  canCreate: true,
  list: async () => (await db.faq.findMany({ orderBy: { sort: "asc" } })).map((f) => ({ id: f.id, label: f.question, detail: f.category, active: f.active })),
  async form(id) {
    const f = id ? await db.faq.findUnique({ where: { id } }) : null;
    if (id && !f) return null;
    return [
      slugField(f?.slug ?? "", !f),
      text("question", "Question", f?.question),
      area("answer", "Answer", f?.answer),
      text("category", "Category", f?.category),
      lines("tags", "Search words", f?.tags ?? []),
      num("sort", "Order", f?.sort ?? 0),
    ];
  },
  async save(id, fd) {
    const existing = id ? await db.faq.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new ActionError("That FAQ doesn't exist.");
    const d = faqSchema.element.parse({ slug: slugOf(fd, existing), question: str(fd, "question"), answer: str(fd, "answer"), category: str(fd, "category"), tags: list(fd, "tags") });
    const data = { ...d, sort: sortOf(fd) };
    const row = existing ? await db.faq.update({ where: { id: existing.id }, data }) : await db.faq.create({ data });
    return { id: row.id, name: row.question, diff: d };
  },
  setActive: async (id, active) => (await db.faq.updateMany({ where: { id }, data: { active } })).count === 1,
};

export const CATALOGUE = { variants, specs, addons, products, "service-types": serviceTypes, warranty, finance, faq } as const satisfies Record<string, CatalogueResource>;

export function catalogueResource(key: string): CatalogueResource | null {
  return Object.hasOwn(CATALOGUE, key) ? CATALOGUE[key as keyof typeof CATALOGUE] : null;
}

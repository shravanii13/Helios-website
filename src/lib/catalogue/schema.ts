/**
 * zod schemas for the version-controlled catalogue in data/*.json.
 *
 * `npm run seed` and `npm run data:check` run validateCatalogue(), which checks
 * each file's shape and then the cross-file references (add-ons ↔ variants,
 * headline specs ↔ spec sheet, hotspots ↔ spec groups, …). Any problem throws a
 * CatalogueError that lists every issue with its file and path.
 */
import { z } from "zod";
import { GALLERY_KINDS, GALLERY_VIEWS } from "../gallery";

// ── Shared pieces ────────────────────────────────────────────────────────────

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "use lowercase-with-dashes");
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "use a #RRGGBB colour");
/** Money in integer paise. Upper bound is a typo guard (₹10 crore). */
const paise = z.int("money must be whole paise (₹1 = 100)").min(0).max(1_000_000_000);
/** A price that has to be above zero (a free colour is the one thing that may be 0). */
const price = paise.min(1, "a price must be more than 0");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use 24-hour HH:MM");

export const SPEC_UNITS = ["kW", "Nm", "kWh", "V", "A", "Ah", "km/h", "kg", "mm", "h", "min", "s", "km", "%", "°"] as const;
export const SPEC_GROUP_KEYS = [
  "powertrain",
  "performance",
  "chassis",
  "suspension_steering",
  "brakes",
  "dimensions_weight",
  "electronics_daq",
  "safety",
] as const;
export const SUBSYSTEMS = [
  "POWERTRAIN",
  "ELECTRICAL",
  "SUSPENSION_STEERING",
  "BRAKES",
  "CHASSIS_BODY",
  "SAFETY_GEAR",
  "MERCHANDISE",
] as const;
export const WARRANTY_COMPONENTS = ["BATTERY_PACK", "MOTOR", "CONTROLLER", "CHASSIS", "ELECTRICS", "OTHER"] as const;

const image = z.object({ src: z.string().startsWith("/"), alt: z.string().min(1) });

// ── Files ────────────────────────────────────────────────────────────────────

export const vehicleSchema = z.object({
  slug,
  name: z.string().min(1),
  tagline: z.string().min(1),
  heroCopy: z.string().min(1),
  overview: z.string().min(1),
  modelPath: z.string().regex(/^\/models\/[\w.-]+\.glb$/, "must be /models/<file>.glb").nullable(),
  posterPath: z.string().startsWith("/").nullable(),
  images: z.array(image),
  hotspots: z
    .array(
      z.object({
        key: slug.or(z.string().regex(/^[a-z_]+$/)),
        label: z.string().min(1),
        specGroupKey: z.enum(SPEC_GROUP_KEYS),
        position: z.string().regex(/^-?\d+(\.\d+)?m? -?\d+(\.\d+)?m? -?\d+(\.\d+)?m?$/, 'use "x y z"').nullable(),
        normal: z.string().nullable(),
      }),
    )
    .min(1),
});

const livery = z
  .object({
    slug,
    name: z.string().min(1),
    swatchHex: hex,
    materials: z.record(z.string().min(1), hex),
    pricePaise: paise.nullable(),
  });

export const variantsSchema = z
  .array(
    z
      .object({
        slug,
        name: z.string().min(1),
        tagline: z.string().min(1),
        basePricePaise: price.nullable(),
        /** true only when the team has confirmed basePricePaise. */
        priceConfirmed: z.boolean(),
        headlineSpecs: z.array(z.object({ specKey: z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/) })).length(4, "exactly four headline specs"),
        features: z.array(z.string().min(1)),
        /** Saved from the data sheet; not shown on the site yet. */
        description: z.string().min(1).optional(),
        gstIncluded: z.boolean().optional(),
        deliveryLeadTime: z.string().min(1).max(100).optional(),
        heroImage: z.string().startsWith("/").nullable(),
        /** Pictures of this variant, in display order (the hero image is moved to the front). */
        gallery: z
          .array(
            z.object({
              file: z.string().regex(/^\/photos\/[a-z0-9-]+\.webp$/, "must be /photos/<name>.webp (made by npm run photos)"),
              view: z.enum(GALLERY_VIEWS),
              /** "cad" = a real CAD screenshot; left out = a concept render. */
              kind: z.enum(GALLERY_KINDS).optional(),
              alt: z.string().min(1).refine((a) => !a.startsWith("TODO"), "describe the picture"),
            }),
          )
          .refine((g) => new Set(g.map((i) => i.file)).size === g.length, "the same file is listed twice")
          .default([]),
        addons: z.array(slug),
        liveries: z.array(livery),
      })
      .superRefine((v, ctx) => {
        if (v.priceConfirmed && v.basePricePaise === null) {
          ctx.addIssue({ code: "custom", path: ["priceConfirmed"], message: "there is no price to confirm" });
        }
      }),
  )
  .min(1);

export const specsSchema = z.object({
  _readme: z.string().optional(),
  groups: z
    .array(
      z.object({
        key: z.enum(SPEC_GROUP_KEYS),
        title: z.string().min(1),
        items: z
          .array(
            z.object({
              key: z.string().regex(/^[a-z0-9_]+$/),
              label: z.string().min(1),
              unit: z.enum(SPEC_UNITS).nullable(),
              note: z.string().optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
  values: z.record(
    slug,
    z.object({
      values: z.record(z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/), z.union([z.number().finite(), z.string().min(1), z.null()])),
    }),
  ),
});

export const addonsSchema = z.array(
  z
    .object({
      slug,
      name: z.string().min(1),
      description: z.string().min(1),
      pricePaise: price.nullable(),
      fits: z.array(slug).min(1),
      stock: z.int().min(0).optional(),
      leadTimeDays: z.int().min(0).max(365).optional(),
    }),
);

export const productsSchema = z.array(
  z
    .object({
      sku: z.string().regex(/^[A-Z0-9-]+$/, "SKU: capitals, digits and dashes"),
      partNumber: z.string().regex(/^[A-Z0-9-]+$/, "part number: capitals, digits and dashes"),
      slug,
      name: z.string().min(1),
      description: z.string().min(1),
      /** A built-in code (SUBSYSTEMS) or a category the team added. */
      subsystem: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9 &/_-]+$/, "letters, numbers, spaces, & / - only"),
      pricePaise: price.nullable(),
      stock: z.int().min(0),
      leadTimeDays: z.int().min(0).nullable(),
      preorder: z.enum(["NONE", "PAY_NOW", "PAY_ON_CONFIRM"]),
      fits: z.array(slug),
      images: z.array(image),
      specs: z.array(z.object({ label: z.string().min(1), value: z.string().min(1), unit: z.enum(SPEC_UNITS).nullable() })),
      shippingWeightGrams: z.int().min(1).max(1_000_000).optional(),
      /** false hides the part from the shop. */
      visible: z.boolean().optional(),
      gstIncluded: z.boolean().optional(),
      dimensionsMm: z.string().regex(/^\d+(\.\d+)? x \d+(\.\d+)? x \d+(\.\d+)?$/, 'use "L x W x H", e.g. 120 x 80 x 40').optional(),
    })
    .superRefine((p, ctx) => {
      if (p.preorder !== "NONE" && p.leadTimeDays === null) {
        ctx.addIssue({ code: "custom", path: ["leadTimeDays"], message: "pre-order parts need a lead time" });
      }
    }),
);

const weekday = z.array(z.tuple([hhmm, hhmm]).refine(([a, b]) => a < b, "open time must be before close time"));

export const serviceSchema = z.object({
  serviceTypes: z.array(
    z
      .object({
        slug,
        name: z.string().min(1),
        description: z.string().min(1),
        durationMinutes: z.int().min(15).max(8 * 60),
        pricePaise: paise.nullable(),
        warrantyEligible: z.boolean(),
      }),
  ),
  locations: z
    .array(
      z.object({
        slug,
        name: z.string().min(1),
        address: z.string().min(1),
        mapUrl: z.url().nullable(),
        timezone: z.literal("Asia/Kolkata"),
        _hoursNote: z.string().optional(),
        hours: z.object({ mon: weekday, tue: weekday, wed: weekday, thu: weekday, fri: weekday, sat: weekday, sun: weekday }),
        slotMinutes: z.union([z.literal(15), z.literal(20), z.literal(30), z.literal(45), z.literal(60)]),
        minNoticeHours: z.int().min(0).max(24 * 14),
        maxAdvanceDays: z.int().min(1).max(365),
        resources: z
          .array(z.object({ kind: z.enum(["TEST_RIDE", "SERVICE_BAY"]), name: z.string().min(1), capacity: z.int().min(1).max(50) }))
          .min(1),
        blackouts: z.array(
          z
            .object({
              startsOn: isoDate,
              endsOn: isoDate,
              resourceKind: z.enum(["TEST_RIDE", "SERVICE_BAY"]).nullable(),
              reason: z.string().min(1),
            })
            .refine((b) => b.startsOn <= b.endsOn, "blackout ends before it starts"),
        ),
      }),
    )
    .min(1),
  testRide: z.object({ _note: z.string().optional(), durationMinutes: z.int().min(5).max(240) }),
});

export const warrantySchema = z
  .array(
    z.object({
      component: z.enum(WARRANTY_COMPONENTS),
      title: z.string().min(1),
      months: z.int().min(0).max(120).nullable(),
      kmLimit: z.int().min(0).nullable(),
      hourLimit: z.int().min(0).nullable(),
      /** Empty = to be confirmed. */
      coverage: z.string(),
      exclusions: z.array(z.string().min(1)),
    }),
  )
  .min(1);

export const financeSchema = z.array(
  z
    .object({
      slug,
      kind: z.enum(["LOAN", "EMI", "PAY_IN_FULL", "OTHER"]),
      name: z.string().min(1),
      /** Empty = to be confirmed. */
      summary: z.string(),
      eligibility: z.array(z.string().min(1)),
      documents: z.array(z.string().min(1)),
      rateMinBps: z.int().min(0).max(5000).nullable(),
      rateMaxBps: z.int().min(0).max(5000).nullable(),
      tenuresMonths: z.array(z.int().min(1).max(120)),
      minDownPct: z.int().min(0).max(100).nullable(),
      /** A partner's name is only ever shown when confirmed is true. */
      partners: z.array(z.object({ name: z.string().min(1), confirmed: z.boolean() })),
      processingFee: z.string().min(1).max(200).optional(),
    })
    .superRefine((f, ctx) => {
      if ((f.rateMinBps === null) !== (f.rateMaxBps === null)) {
        ctx.addIssue({ code: "custom", path: ["rateMaxBps"], message: "set both rateMinBps and rateMaxBps, or neither" });
      }
      if (f.rateMinBps !== null && f.rateMaxBps !== null && f.rateMinBps > f.rateMaxBps) {
        ctx.addIssue({ code: "custom", path: ["rateMaxBps"], message: "rateMaxBps is below rateMinBps" });
      }
    }),
);

export const faqSchema = z.array(
  z.object({
    slug,
    category: z.string().min(1),
    question: z.string().min(1).max(200),
    answer: z.string().min(1).max(2000),
    tags: z.array(z.string().min(1)),
  }),
);

const text = z.string().trim().min(1).max(2000);
const url = z.url({ protocol: /^https$/, error: "use a full https:// link" }).nullable();

export const contactSchema = z.object({
  email: z.email(),
  emailConfirmed: z.boolean(),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/, "use +91XXXXXXXXXX, no spaces").nullable(),
  whatsapp: z.string().regex(/^[1-9]\d{7,14}$/, "digits only with country code, e.g. 919800000000").nullable(),
  workshop: z.object({ name: text, lines: z.array(text).min(1), mapUrl: url }),
  social: z.object({ instagram: url, linkedin: url, youtube: url }),
});

export const contentSchema = z.object({
  emiDisclaimer: text,
  warrantyClaimProcess: text,
  legal: z.record(z.string(), z.object({ todo: text, value: text.nullable() })),
});

/** Which values the team has confirmed through the data sheet (npm run data:import). */
export const confirmedSchema = z.record(z.string(), z.object({ appliedAt: z.string(), note: z.string().optional() }));

// ── Whole catalogue ──────────────────────────────────────────────────────────

export const catalogueFiles = {
  "vehicle.json": vehicleSchema,
  "variants.json": variantsSchema,
  "specs.json": specsSchema,
  "addons.json": addonsSchema,
  "products.json": productsSchema,
  "service.json": serviceSchema,
  "warranty.json": warrantySchema,
  "finance.json": financeSchema,
  "faq.json": faqSchema,
  "contact.json": contactSchema,
  "content.json": contentSchema,
  "confirmed.json": confirmedSchema,
} as const;

export type CatalogueFileName = keyof typeof catalogueFiles;
export type Catalogue = {
  vehicle: z.infer<typeof vehicleSchema>;
  variants: z.infer<typeof variantsSchema>;
  specs: z.infer<typeof specsSchema>;
  addons: z.infer<typeof addonsSchema>;
  products: z.infer<typeof productsSchema>;
  service: z.infer<typeof serviceSchema>;
  warranty: z.infer<typeof warrantySchema>;
  finance: z.infer<typeof financeSchema>;
  faq: z.infer<typeof faqSchema>;
  contact: z.infer<typeof contactSchema>;
  content: z.infer<typeof contentSchema>;
  confirmed: z.infer<typeof confirmedSchema>;
};

export class CatalogueError extends Error {
  constructor(public issues: string[]) {
    super(`Catalogue data is invalid (${issues.length} problem${issues.length === 1 ? "" : "s"}):\n  - ${issues.join("\n  - ")}`);
    this.name = "CatalogueError";
  }
}

function dupes(values: string[]): string[] {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const v of values) (seen.has(v) ? out : seen).add(v);
  return [...out];
}

/** Validate raw parsed JSON for every file, then cross-file references. */
export function validateCatalogue(raw: Record<CatalogueFileName, unknown>): Catalogue {
  const issues: string[] = [];
  const parsed: Partial<Record<CatalogueFileName, unknown>> = {};

  for (const [file, schema] of Object.entries(catalogueFiles) as [CatalogueFileName, z.ZodType][]) {
    const res = schema.safeParse(raw[file]);
    if (res.success) parsed[file] = res.data;
    else for (const i of res.error.issues) issues.push(`${file} › ${i.path.join(".") || "(root)"}: ${i.message}`);
  }
  if (issues.length) throw new CatalogueError(issues);

  const c: Catalogue = {
    vehicle: parsed["vehicle.json"] as Catalogue["vehicle"],
    variants: parsed["variants.json"] as Catalogue["variants"],
    specs: parsed["specs.json"] as Catalogue["specs"],
    addons: parsed["addons.json"] as Catalogue["addons"],
    products: parsed["products.json"] as Catalogue["products"],
    service: parsed["service.json"] as Catalogue["service"],
    warranty: parsed["warranty.json"] as Catalogue["warranty"],
    finance: parsed["finance.json"] as Catalogue["finance"],
    faq: parsed["faq.json"] as Catalogue["faq"],
    contact: parsed["contact.json"] as Catalogue["contact"],
    content: parsed["content.json"] as Catalogue["content"],
    confirmed: parsed["confirmed.json"] as Catalogue["confirmed"],
  };

  const variantSlugs = new Set(c.variants.map((v) => v.slug));
  const addonSlugs = new Set(c.addons.map((a) => a.slug));
  const specKeys = new Set(c.specs.groups.flatMap((g) => g.items.map((i) => `${g.key}.${i.key}`)));
  const groupKeys = new Set(c.specs.groups.map((g) => g.key));

  // Uniqueness
  const uniq: [string, string[]][] = [
    ["variants.json slug", c.variants.map((v) => v.slug)],
    ["addons.json slug", c.addons.map((a) => a.slug)],
    ["products.json slug", c.products.map((p) => p.slug)],
    ["products.json sku", c.products.map((p) => p.sku)],
    ["products.json partNumber", c.products.map((p) => p.partNumber)],
    ["service.json serviceTypes.slug", c.service.serviceTypes.map((s) => s.slug)],
    ["service.json locations.slug", c.service.locations.map((l) => l.slug)],
    ["warranty.json component", c.warranty.map((w) => w.component)],
    ["finance.json slug", c.finance.map((f) => f.slug)],
    ["faq.json slug", c.faq.map((f) => f.slug)],
    ["vehicle.json hotspots.key", c.vehicle.hotspots.map((h) => h.key)],
    ["specs.json groups.key", c.specs.groups.map((g) => g.key)],
  ];
  for (const [label, list] of uniq) for (const d of dupes(list)) issues.push(`${label}: "${d}" is used more than once`);
  for (const v of c.variants) for (const d of dupes(v.liveries.map((l) => l.slug))) issues.push(`variants.json › ${v.slug}: livery "${d}" repeated`);
  for (const g of c.specs.groups) for (const d of dupes(g.items.map((i) => i.key))) issues.push(`specs.json › ${g.key}: item "${d}" repeated`);
  for (const l of c.service.locations) for (const d of dupes(l.resources.map((r) => r.kind))) issues.push(`service.json › ${l.slug}: two resources of kind ${d}`);

  // Variants ↔ add-ons (both sides must agree)
  for (const v of c.variants) {
    for (const a of v.addons) if (!addonSlugs.has(a)) issues.push(`variants.json › ${v.slug}: unknown add-on "${a}"`);
    for (const h of v.headlineSpecs) if (!specKeys.has(h.specKey)) issues.push(`variants.json › ${v.slug}: headline spec "${h.specKey}" is not in specs.json`);
    if (!c.specs.values[v.slug]) issues.push(`specs.json › values: missing an entry for variant "${v.slug}"`);
  }
  for (const a of c.addons) {
    for (const vs of a.fits) {
      if (!variantSlugs.has(vs)) issues.push(`addons.json › ${a.slug}: fits unknown variant "${vs}"`);
      else if (!c.variants.find((v) => v.slug === vs)!.addons.includes(a.slug))
        issues.push(`addons.json › ${a.slug} fits "${vs}", but variants.json › ${vs}.addons doesn't list it`);
    }
  }
  for (const v of c.variants)
    for (const a of v.addons) {
      const addon = c.addons.find((x) => x.slug === a);
      if (addon && !addon.fits.includes(v.slug)) issues.push(`variants.json › ${v.slug} lists "${a}", but addons.json › ${a}.fits doesn't include it`);
    }

  // Spec values reference real items and variants
  for (const [vs, entry] of Object.entries(c.specs.values)) {
    if (!variantSlugs.has(vs)) issues.push(`specs.json › values: unknown variant "${vs}"`);
    for (const k of Object.keys(entry.values)) if (!specKeys.has(k)) issues.push(`specs.json › values.${vs}: "${k}" is not defined in groups`);
  }

  // Products, hotspots
  for (const p of c.products) for (const vs of p.fits) if (!variantSlugs.has(vs)) issues.push(`products.json › ${p.slug}: fits unknown variant "${vs}"`);
  for (const h of c.vehicle.hotspots) if (!groupKeys.has(h.specGroupKey)) issues.push(`vehicle.json › hotspot ${h.key}: spec group "${h.specGroupKey}" not in specs.json`);

  if (issues.length) throw new CatalogueError(issues);
  return c;
}

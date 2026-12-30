/**
 * What the site shows right now: the data/*.json files with the database's values
 * laid over them, so admin-panel edits and live stock are what the sheets export
 * and what an import is compared against.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- works on raw data/*.json */
import type { PrismaClient } from "../../generated/prisma/client";
import type { Data } from "./fields";

export async function loadDbState(db: PrismaClient) {
  const [vehicle, variants, addons, products, serviceTypes, locations, warranty, finance, faq] = await Promise.all([
    db.vehicle.findFirst(),
    db.variant.findMany({
      orderBy: { sort: "asc" },
      include: {
        liveries: { orderBy: { sort: "asc" } },
        addons: { include: { addon: { select: { slug: true, sort: true } } } },
        specGroups: { orderBy: { sort: "asc" }, include: { items: { orderBy: { sort: "asc" } } } },
      },
    }),
    db.addon.findMany({ orderBy: { sort: "asc" }, include: { fits: { include: { variant: { select: { slug: true } } } } } }),
    db.product.findMany({ orderBy: { name: "asc" }, include: { fits: { include: { variant: { select: { slug: true } } } } } }),
    db.serviceType.findMany({ orderBy: { sort: "asc" } }),
    db.location.findMany({ include: { resources: true, blackouts: { orderBy: { startsOn: "asc" } } } }),
    db.warrantyTerm.findMany(),
    db.financeOption.findMany({ orderBy: { sort: "asc" } }),
    db.faq.findMany({ orderBy: { sort: "asc" } }),
  ]);
  return { vehicle, variants, addons, products, serviceTypes, locations, warranty, finance, faq };
}
export type DbState = Awaited<ReturnType<typeof loadDbState>>;

/** Keeps the file's order, then appends what only the database has. */
function ordered(file: string[], db: string[]) {
  return [...file.filter((s) => db.includes(s)), ...db.filter((s) => !file.includes(s))];
}
const optional = (target: any, prop: string, value: unknown) => {
  if (value === null || value === undefined) delete target[prop];
  else target[prop] = value;
};
const day = (d: Date) => d.toISOString().slice(0, 10);

export function overlayDb(files: Data, state: DbState): Data {
  const d: Data = structuredClone(files);
  const activeVariants = new Set(state.variants.filter((v) => v.active).map((v) => v.slug));

  if (state.vehicle) {
    const { name, tagline, heroCopy, overview } = state.vehicle;
    Object.assign(d.vehicle, { name, tagline, heroCopy, overview });
  }

  // Add-ons: a deactivated one is gone from the site.
  const gone = new Set(state.addons.filter((a) => !a.active).map((a) => a.slug));
  d.addons = d.addons.filter((a: any) => !gone.has(a.slug));
  for (const row of state.addons.filter((a) => a.active)) {
    let a = d.addons.find((x: any) => x.slug === row.slug);
    if (!a) d.addons.push((a = { slug: row.slug, fits: [] }));
    Object.assign(a, { name: row.name, description: row.description, pricePaise: row.pricePaise });
    a.fits = ordered(a.fits, row.fits.map((f) => f.variant.slug).filter((s) => activeVariants.has(s)));
  }
  const addonSlugs = new Set(d.addons.map((a: any) => a.slug));

  for (const row of state.variants) {
    let v = d.variants.find((x: any) => x.slug === row.slug);
    if (!v) {
      if (!row.active) continue;
      d.variants.push((v = { slug: row.slug, heroImage: row.heroImage, gallery: row.gallery, addons: [], liveries: [] }));
    }
    Object.assign(v, { name: row.name, tagline: row.tagline, basePricePaise: row.basePricePaise, priceConfirmed: row.priceConfirmed, features: row.features });
    v.headlineSpecs = row.headlineSpecKeys.map((specKey) => ({ specKey }));
    optional(v, "gstIncluded", row.gstIncluded);
    v.liveries = row.liveries.filter((l) => l.active).map((l) => ({ slug: l.slug, name: l.name, swatchHex: l.swatchHex, materials: l.materials, pricePaise: l.pricePaise }));
    const offered = [...row.addons].sort((a, b) => a.addon.sort - b.addon.sort).map((f) => f.addon.slug);
    v.addons = ordered(v.addons, offered.filter((s) => addonSlugs.has(s)));

    const sv = (d.specs.values[row.slug] ??= { values: {} });
    const items = row.specGroups.flatMap((g) => g.items.map((i) => ({ ...i, specKey: `${g.key}.${i.key}` })));
    const units = new Map(d.specs.groups.flatMap((g: any) => g.items.map((i: any) => [`${g.key}.${i.key}`, i.unit])));
    for (const i of items) {
      if (!units.has(i.specKey)) continue;
      const file = sv.values[i.specKey];
      if (i.value === null) sv.values[i.specKey] = null;
      else if (file === null || file === undefined || String(file) !== i.value) sv.values[i.specKey] = units.get(i.specKey) && Number.isFinite(Number(i.value)) ? Number(i.value) : i.value;
    }
  }

  // Products: inactive and not in the files means removed; inactive but listed means hidden.
  const listed = new Set(d.products.map((p: any) => p.slug));
  for (const row of state.products) {
    if (!row.active && !listed.has(row.slug)) continue;
    let p = d.products.find((x: any) => x.slug === row.slug);
    if (!p) d.products.push((p = { slug: row.slug, fits: [] }));
    const { sku, partNumber, name, description, subsystem, pricePaise, stock, leadTimeDays, preorder, images, specs } = row;
    Object.assign(p, { sku, partNumber, name, description, subsystem, pricePaise, stock, leadTimeDays, preorder, images, specs });
    p.fits = ordered(p.fits, row.fits.map((f) => f.variant.slug).filter((s) => activeVariants.has(s)));
    optional(p, "gstIncluded", row.gstIncluded);
    if (!row.active) p.visible = false;
    else if (p.visible === false) delete p.visible;
  }

  const bySlug = (list: any[], rows: any[], pick: (r: any) => object, id = "slug") => {
    for (const row of rows) {
      let item = list.find((x) => x[id] === row[id]);
      if (row.active === false) {
        if (item) list.splice(list.indexOf(item), 1);
        continue;
      }
      if (!item) {
        list.push((item = { [id]: row[id] }));
      }
      Object.assign(item, pick(row));
    }
  };
  bySlug(d.service.serviceTypes, state.serviceTypes, (s) => ({ name: s.name, description: s.description, durationMinutes: s.durationMinutes, pricePaise: s.pricePaise, warrantyEligible: s.warrantyEligible }));
  bySlug(d.warranty, state.warranty, (w) => ({ title: w.title, months: w.months, kmLimit: w.kmLimit, hourLimit: w.hourLimit, coverage: w.coverage, exclusions: w.exclusions }), "component");
  bySlug(d.finance, state.finance, (f) => ({
    kind: f.kind,
    name: f.name,
    summary: f.summary,
    eligibility: f.eligibility,
    documents: f.documents,
    rateMinBps: f.rateMinBps,
    rateMaxBps: f.rateMaxBps,
    tenuresMonths: f.tenuresMonths,
    minDownPct: f.minDownPct,
    partners: f.partners,
  }));
  bySlug(d.faq, state.faq, (f) => ({ question: f.question, answer: f.answer, category: f.category, tags: f.tags }));

  // Only locations the files know about: there is no admin screen that adds one.
  for (const l of d.service.locations) {
    const row = state.locations.find((x) => x.slug === l.slug);
    if (!row) continue;
    Object.assign(l, { name: row.name, address: row.address, mapUrl: row.mapUrl, hours: row.hours, slotMinutes: row.slotMinutes, minNoticeHours: row.minNoticeHours, maxAdvanceDays: row.maxAdvanceDays });
    for (const r of l.resources) r.capacity = row.resources.find((x) => x.kind === r.kind)?.capacity ?? r.capacity;
    l.blackouts = row.blackouts.map((b) => ({ startsOn: day(b.startsOn), endsOn: day(b.endsOn), resourceKind: b.resourceKind, reason: b.reason }));
    d.service.testRide.durationMinutes = row.testRideMinutes;
  }
  return d;
}

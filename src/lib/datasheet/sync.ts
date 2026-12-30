/**
 * Applies what a sheet changed, and nothing else. `before` is what the site showed
 * and `after` is that plus the sheet's changes, so anything equal in both is never
 * written: live stock, reservations and admin edits stay as they are.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- works on raw data/*.json */
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import type { Data } from "./fields";

type Tx = Prisma.TransactionClient;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const identity = (x: any): string => String((x && typeof x === "object" && (x.slug ?? x.key ?? x.component)) || JSON.stringify(x));

/** The named properties of `b` that differ from `a`. */
function changed(a: any, b: any, props: string[], absent: unknown = null) {
  return Object.fromEntries(props.filter((p) => !same(a?.[p], b[p])).map((p) => [p, b[p] === undefined ? absent : b[p]]));
}
const delta = (a: string[], b: string[]) => ({ added: b.filter((x) => !a.includes(x)), removed: a.filter((x) => !b.includes(x)) });
function diffList<T>(a: T[], b: T[]) {
  const was = new Map(a.map((x) => [identity(x), x]));
  const is = new Set(b.map(identity));
  return {
    added: b.filter((x) => !was.has(identity(x))),
    removed: a.filter((x) => !is.has(identity(x))),
    changed: b.flatMap((x) => (was.has(identity(x)) && !same(was.get(identity(x)), x) ? [[was.get(identity(x))!, x] as const] : [])),
  };
}

/** The same change made to the data files, without copying admin edits into them. */
export function applyToFiles(files: any, before: any, after: any): any {
  if (same(before, after)) return files;
  if (same(files, before) || files === undefined) return structuredClone(after);
  if (Array.isArray(after) && Array.isArray(before) && Array.isArray(files)) {
    const [a, b, f] = [before.map(identity), after.map(identity), files.map(identity)];
    const out = files.filter((x) => !(a.includes(identity(x)) && !b.includes(identity(x))));
    for (const item of after) {
      const id = identity(item);
      const was = before[a.indexOf(id)];
      const at = out.findIndex((x) => identity(x) === id);
      if (!a.includes(id)) {
        if (!f.includes(id)) out.push(structuredClone(item));
      } else if (at >= 0) out[at] = applyToFiles(out[at], was, item);
      else if (!same(was, item)) out.push(structuredClone(item));
    }
    return out;
  }
  if (after && before && typeof after === "object" && typeof before === "object") {
    const out = structuredClone(files);
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (same(before[k], after[k])) continue;
      if (after[k] === undefined) delete out[k];
      else out[k] = applyToFiles(out[k], before[k], after[k]);
    }
    return out;
  }
  return structuredClone(after);
}

const must = <T>(row: T | null, what: string): T => {
  if (!row) throw new Error(`${what} isn't in the database yet. Run "npm run seed" on a fresh database first.`);
  return row;
};

export async function syncDb(tx: Tx, before: Data, after: Data) {
  const variantRows = await tx.variant.findMany({ select: { id: true, slug: true } });
  const variantId = (slug: string) => must(variantRows.find((v) => v.slug === slug) ?? null, `Variant "${slug}"`).id;

  const vehicle = changed(before.vehicle, after.vehicle, ["name", "tagline", "heroCopy", "overview"]);
  if (Object.keys(vehicle).length) await tx.vehicle.updateMany({ data: vehicle });

  // ── Add-ons (first, so variants can link to new ones) ──
  const addons = diffList<any>(before.addons, after.addons);
  for (const a of addons.added) {
    const data = { name: a.name, description: a.description, pricePaise: a.pricePaise, active: true };
    const sort = (await tx.addon.count()) + 1;
    await tx.addon.upsert({ where: { slug: a.slug }, create: { slug: a.slug, sort, ...data }, update: data });
  }
  if (addons.removed.length) await tx.addon.updateMany({ where: { slug: { in: addons.removed.map((a) => a.slug) } }, data: { active: false } });
  for (const [a, b] of addons.changed) {
    const data = changed(a, b, ["name", "description", "pricePaise"]);
    if (Object.keys(data).length) await tx.addon.update({ where: { slug: b.slug }, data });
  }
  const addonId = async (slug: string) => must(await tx.addon.findUnique({ where: { slug }, select: { id: true } }), `Add-on "${slug}"`).id;

  // ── Which add-on fits which variant (both lists say the same thing) ──
  const pairs = (d: Data) => [
    ...d.variants.flatMap((v: any) => v.addons.map((a: string) => `${a}|${v.slug}`)),
    ...d.addons.flatMap((a: any) => a.fits.map((v: string) => `${a.slug}|${v}`)),
  ];
  const fits = delta([...new Set<string>(pairs(before))], [...new Set<string>(pairs(after))]);
  const removedAddons = new Set(addons.removed.map((a) => a.slug));
  for (const pair of [...fits.added, ...fits.removed]) {
    const [addon, variant] = pair.split("|") as [string, string];
    const key = { addonId: await addonId(addon), variantId: variantId(variant) };
    if (fits.added.includes(pair)) await tx.addonFit.upsert({ where: { addonId_variantId: key }, create: key, update: {} });
    else if (!removedAddons.has(addon)) await tx.addonFit.deleteMany({ where: key });
  }

  // ── Variants and their colours ──
  for (const [a, b] of diffList<any>(before.variants, after.variants).changed) {
    const id = variantId(b.slug);
    const data: any = changed(a, b, ["name", "tagline", "basePricePaise", "priceConfirmed", "gstIncluded", "features"]);
    if (Object.keys(data).length) await tx.variant.update({ where: { id }, data });
    const colours = diffList<any>(a.liveries, b.liveries);
    for (const l of colours.removed) await tx.livery.deleteMany({ where: { variantId: id, slug: l.slug } });
    for (const l of colours.added) {
      const sort = (await tx.livery.count({ where: { variantId: id } })) + 1;
      await tx.livery.upsert({ where: { variantId_slug: { variantId: id, slug: l.slug } }, create: { ...l, sort, variantId: id }, update: { ...l, active: true } });
    }
    for (const [from, to] of colours.changed) {
      const props = changed(from, to, ["name", "swatchHex", "materials", "pricePaise"]);
      await tx.livery.update({ where: { variantId_slug: { variantId: id, slug: to.slug } }, data: props });
    }
  }

  // ── Spec values ──
  const specKeys: string[] = after.specs.groups.flatMap((g: any) => g.items.map((i: any) => `${g.key}.${i.key}`));
  const spec = (d: Data, v: string, k: string) => {
    const value = d.specs.values[v]?.values[k];
    return { value: value === null || value === undefined ? null : String(value) };
  };
  for (const v of after.variants) {
    for (const k of specKeys) {
      const data = changed(spec(before, v.slug, k), spec(after, v.slug, k), ["value"]);
      if (!Object.keys(data).length) continue;
      const [group, key] = k.split(".") as [string, string];
      const res = await tx.specItem.updateMany({ where: { key, group: { key: group, variantId: variantId(v.slug) } }, data });
      if (!res.count) must(null, `Spec "${k}" for ${v.slug}`);
    }
  }

  // ── Parts ──
  const products = diffList<any>(before.products, after.products);
  const linkFits = async (productId: string, added: string[], removed: string[]) => {
    for (const v of removed) await tx.productFit.deleteMany({ where: { productId, variantId: variantId(v) } });
    for (const v of added) {
      const key = { productId, variantId: variantId(v) };
      await tx.productFit.upsert({ where: { productId_variantId: key }, create: key, update: {} });
    }
  };
  for (const p of products.added) {
    const { fits: wanted, visible, shippingWeightGrams, dimensionsMm, gstIncluded, ...rest } = p;
    void [shippingWeightGrams, dimensionsMm]; // kept in data/ only
    // A plain create: a clashing slug or SKU must fail, never take over another row.
    const row = await tx.product.create({ data: { ...rest, gstIncluded: gstIncluded ?? null, active: visible ?? true } });
    await linkFits(row.id, wanted, []);
  }
  if (products.removed.length) await tx.product.updateMany({ where: { slug: { in: products.removed.map((p) => p.slug) } }, data: { active: false } });
  for (const [a, b] of products.changed) {
    const row = must(await tx.product.findUnique({ where: { slug: b.slug }, select: { id: true } }), `Part "${b.slug}"`);
    const data: any = changed(a, b, ["sku", "partNumber", "name", "description", "subsystem", "pricePaise", "leadTimeDays", "preorder", "images", "specs", "gstIncluded"]);
    if ((a.visible ?? true) !== (b.visible ?? true)) data.active = b.visible ?? true;
    if (Object.keys(data).length) await tx.product.update({ where: { id: row.id }, data });
    if (a.stock !== b.stock) {
      // Only over the number the preview showed: an order placed in between must not be undone.
      const res = await tx.product.updateMany({ where: { id: row.id, stock: a.stock }, data: { stock: b.stock } });
      if (!res.count) throw new Error(`Stock of "${b.name}" changed while importing (someone ordered). Run the import again.`);
    }
    const f = delta(a.fits, b.fits);
    await linkFits(row.id, f.added, f.removed);
  }

  // ── Service, warranty, finance, FAQs ──
  const simple = async (
    a: any[],
    b: any[],
    props: string[],
    write: { create: (x: any) => Promise<unknown>; update: (x: any, data: any) => Promise<unknown> },
  ) => {
    const d = diffList<any>(a, b);
    for (const x of d.added) await write.create(x);
    for (const [from, to] of d.changed) {
      const data = changed(from, to, props);
      if (Object.keys(data).length) await write.update(to, data);
    }
  };
  await simple(before.service.serviceTypes, after.service.serviceTypes, ["name", "description", "durationMinutes", "pricePaise", "warrantyEligible"], {
    create: (x) => tx.serviceType.create({ data: x }),
    update: (x, data) => tx.serviceType.update({ where: { slug: x.slug }, data }),
  });
  await simple(before.warranty, after.warranty, ["title", "months", "kmLimit", "hourLimit", "coverage", "exclusions"], {
    create: (x) => tx.warrantyTerm.create({ data: x }),
    update: (x, data) => tx.warrantyTerm.update({ where: { component: x.component }, data }),
  });
  await simple(before.finance, after.finance, ["name", "summary", "eligibility", "documents", "rateMinBps", "rateMaxBps", "tenuresMonths", "minDownPct", "partners"], {
    create: (x) => {
      const { processingFee, ...data } = x;
      void processingFee;
      return tx.financeOption.create({ data });
    },
    update: (x, data) => tx.financeOption.update({ where: { slug: x.slug }, data }),
  });
  await simple(before.faq, after.faq, ["question", "answer", "category", "tags"], {
    create: (x) => tx.faq.create({ data: x }),
    update: (x, data) => tx.faq.update({ where: { slug: x.slug }, data }),
  });

  for (const l of after.service.locations) {
    const was = before.service.locations.find((x: any) => x.slug === l.slug);
    const data: any = changed(was, l, ["name", "address", "mapUrl", "hours", "slotMinutes", "minNoticeHours", "maxAdvanceDays"]);
    if (before.service.testRide.durationMinutes !== after.service.testRide.durationMinutes) data.testRideMinutes = after.service.testRide.durationMinutes;
    if (!before.confirmed["testRide|durationMinutes"] && after.confirmed["testRide|durationMinutes"]) data.rideMinutesConfirmed = true;
    if (!Object.keys(data).length && was && same(was.resources, l.resources) && same(was.blackouts, l.blackouts)) continue;
    const row = must(await tx.location.findUnique({ where: { slug: l.slug }, select: { id: true } }), `Location "${l.slug}"`);
    if (Object.keys(data).length) await tx.location.update({ where: { id: row.id }, data });
    for (const r of l.resources) {
      if (same(was?.resources.find((x: any) => x.kind === r.kind), r)) continue;
      await tx.resource.updateMany({ where: { locationId: row.id, kind: r.kind }, data: { name: r.name, capacity: r.capacity } });
    }
    if (!same(was?.blackouts, l.blackouts)) {
      await tx.blackout.deleteMany({ where: { locationId: row.id } });
      await tx.blackout.createMany({
        data: l.blackouts.map((b: any) => ({ locationId: row.id, startsOn: new Date(`${b.startsOn}T00:00:00Z`), endsOn: new Date(`${b.endsOn}T00:00:00Z`), resourceKind: b.resourceKind, reason: b.reason })),
      });
    }
  }
}

export type Removal = { kind: "part" | "addon" | "colour"; slug: string; name: string; variants?: string[] };

/** Open orders, quotes and enquiries that mention something about to be removed. */
export async function openReferences(db: PrismaClient | Tx, removals: Removal[]): Promise<string[]> {
  const out: string[] = [];
  const leads = removals.some((r) => r.kind !== "part") ? await db.lead.findMany({ where: { status: { not: "CLOSED" } }, select: { id: true, config: true } }) : [];
  for (const r of removals) {
    if (r.kind === "part") {
      const items = await db.orderItem.findMany({
        where: { product: { slug: r.slug }, order: { status: { notIn: ["DELIVERED", "CANCELLED"] } } },
        select: { order: { select: { number: true, status: true } } },
      });
      for (const { order } of items) out.push(`${r.name}: order ${order.number} is ${order.status.replace(/_/g, " ").toLowerCase()}`);
      const product = await db.product.findUnique({ where: { slug: r.slug }, select: { partNumber: true } });
      const quotes = product ? await db.quoteRequest.findMany({ where: { status: { in: ["REQUESTED", "QUOTED", "ACCEPTED"] } }, select: { ref: true, items: true } }) : [];
      for (const q of quotes) {
        if ((q.items as { partNumber?: string }[]).some((i) => i.partNumber === product!.partNumber)) out.push(`${r.name}: quote request ${q.ref} is open`);
      }
    } else {
      // Add-ons and colours are only recorded on sales and finance enquiries.
      for (const lead of leads) {
        const c = lead.config as { variant?: { slug: string }; livery?: { slug: string }; addons?: { slug: string }[] } | null;
        const hit = r.kind === "addon" ? c?.addons?.some((a) => a.slug === r.slug) : c?.livery?.slug === r.slug && r.variants?.includes(c.variant?.slug ?? "");
        if (hit) out.push(`${r.name}: an open enquiry (…${lead.id.slice(-6).toUpperCase()}) asks for it`);
      }
    }
  }
  return out;
}

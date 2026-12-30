import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { galleryFor, type GalleryEntry, type GalleryImage } from "@/lib/gallery";
import photoBlur from "@data/photo-blur.json";

/**
 * Read side of the catalogue. Everything is cached under the "catalogue" tag;
 * admin edits call revalidateTag("catalogue") so changes show up at once.
 * Spec values come from SpecItem rows only, so the compare table, hotspots,
 * PDF and chatbot all read the same numbers.
 */

export type SpecValue = { key: string; label: string; value: string | null; unit: string | null };
export type SpecGroupView = { key: string; title: string; items: SpecValue[] };
export type ImageRef = { src: string; alt: string };
export type HotspotView = { key: string; label: string; specGroupKey: string; position: string | null; normal: string | null };
export type LiveryView = { slug: string; name: string; swatchHex: string; materials: Record<string, string>; pricePaise: number | null };
export type AddonView = { slug: string; name: string; description: string; pricePaise: number | null };
export type VariantFull = {
  slug: string;
  name: string;
  tagline: string;
  basePricePaise: number | null;
  priceConfirmed: boolean;
  gstIncluded: boolean | null;
  heroImage: string | null;
  /** Hero first. Empty when the variant has no pictures. */
  gallery: GalleryImage[];
  features: string[];
  headline: SpecValue[];
  specGroups: SpecGroupView[];
  liveries: LiveryView[];
  addons: AddonView[];
};
export type FinanceOptionView = {
  slug: string;
  kind: "LOAN" | "EMI" | "PAY_IN_FULL" | "OTHER";
  name: string;
  summary: string;
  eligibility: string[];
  documents: string[];
  rateMinBps: number | null;
  rateMaxBps: number | null;
  tenuresMonths: number[];
  minDownPct: number | null;
  /** Only partners with confirmed: true ever leave the server. */
  confirmedPartners: string[];
};

export async function getVehicle() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  const v = await db.vehicle.findUniqueOrThrow({
    where: { slug: "gt27" },
    include: { hotspots: { orderBy: { sort: "asc" } } },
  });
  return {
    slug: v.slug,
    name: v.name,
    tagline: v.tagline,
    heroCopy: v.heroCopy,
    overview: v.overview,
    modelPath: v.modelPath,
    posterPath: v.posterPath,
    images: (v.images ?? []) as ImageRef[],
    hotspots: v.hotspots.map(({ key, label, specGroupKey, position, normal }) => ({ key, label, specGroupKey, position, normal })) as HotspotView[],
  };
}

export async function getVariantsFull(): Promise<VariantFull[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  const variants = await db.variant.findMany({
    where: { active: true },
    orderBy: { sort: "asc" },
    include: {
      liveries: { where: { active: true }, orderBy: { sort: "asc" } },
      specGroups: { orderBy: { sort: "asc" }, include: { items: { orderBy: { sort: "asc" } } } },
      addons: { include: { addon: true } },
    },
  });
  // A spec row is listed only once at least one variant has a value for it; a section with no rows goes too.
  const published = new Set(variants.flatMap((v) => v.specGroups.flatMap((g) => g.items.filter((i) => i.value !== null).map((i) => `${g.key}.${i.key}`))));
  return variants.map((v) => {
    const allGroups: SpecGroupView[] = v.specGroups.map((g) => ({
      key: g.key,
      title: g.title,
      items: g.items.map((i) => ({ key: `${g.key}.${i.key}`, label: i.label, value: i.value, unit: i.unit })),
    }));
    const byKey = new Map(allGroups.flatMap((g) => g.items.map((i) => [i.key, i] as const)));
    return {
      slug: v.slug,
      name: v.name,
      tagline: v.tagline,
      // Only a confirmed price reaches the site.
      basePricePaise: v.priceConfirmed ? v.basePricePaise : null,
      priceConfirmed: v.priceConfirmed,
      gstIncluded: v.gstIncluded,
      heroImage: v.heroImage,
      gallery: galleryFor({ name: v.name, heroImage: v.heroImage, gallery: (v.gallery ?? []) as GalleryEntry[] }, photoBlur),
      features: v.features,
      headline: v.headlineSpecKeys.map((k) => byKey.get(k)).filter((s): s is SpecValue => Boolean(s)),
      specGroups: allGroups.map((g) => ({ ...g, items: g.items.filter((i) => published.has(i.key)) })).filter((g) => g.items.length > 0),
      liveries: v.liveries.map((l) => ({
        slug: l.slug,
        name: l.name,
        swatchHex: l.swatchHex,
        materials: (l.materials ?? {}) as Record<string, string>,
        pricePaise: l.pricePaise,
      })),
      addons: v.addons
        .map((f) => f.addon)
        .filter((a) => a.active)
        .sort((a, b) => a.sort - b.sort)
        .map((a) => ({ slug: a.slug, name: a.name, description: a.description, pricePaise: a.pricePaise })),
    };
  });
}

/** Light version for cards and strips. */
export async function getVariantSummaries() {
  const variants = await getVariantsFull();
  return variants.map(({ slug, name, tagline, basePricePaise, priceConfirmed, gstIncluded, gallery, headline }) => ({
    slug,
    name,
    tagline,
    basePricePaise,
    priceConfirmed,
    gstIncluded,
    gallery,
    headline,
  }));
}

export async function getFinanceOptions(): Promise<FinanceOptionView[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  const rows = await db.financeOption.findMany({ where: { active: true }, orderBy: { sort: "asc" } });
  return rows.map((f) => ({
    slug: f.slug,
    kind: f.kind,
    name: f.name,
    summary: f.summary,
    eligibility: f.eligibility,
    documents: f.documents,
    rateMinBps: f.rateMinBps,
    rateMaxBps: f.rateMaxBps,
    tenuresMonths: f.tenuresMonths,
    minDownPct: f.minDownPct,
    confirmedPartners: ((f.partners ?? []) as { name: string; confirmed: boolean }[]).filter((p) => p.confirmed === true).map((p) => p.name),
  }));
}

export async function getFaqs(limit?: number) {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db.faq.findMany({ where: { active: true }, orderBy: { sort: "asc" }, take: limit });
}

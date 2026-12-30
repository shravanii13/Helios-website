/**
 * npm run seed
 *
 * Validates data/*.json (fails loudly on any bad value) and writes the catalogue
 * into the database. Safe to re-run: rows are upserted by their slug / key.
 * Rows that have disappeared from the data files are deactivated, not deleted,
 * because orders and bookings may still point at them.
 *
 * Note: after go-live the admin panel becomes the place to edit the catalogue.
 * Re-running the seed overwrites admin edits for the rows it touches.
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });

import { loadCatalogue } from "../src/lib/catalogue/load";
import { CatalogueError } from "../src/lib/catalogue/schema";
import { createPrisma } from "../src/lib/prisma";

async function main() {
  // SEED_DATA_DIR: the browser tests seed their own catalogue, then put data/ back.
  const c = await loadCatalogue(process.env.SEED_DATA_DIR || undefined);
  const db = createPrisma();
  const t0 = Date.now();

  try {
    await db.$transaction(
      async (tx) => {
        // Vehicle + hotspots
        const vehicleData = {
          name: c.vehicle.name,
          tagline: c.vehicle.tagline,
          heroCopy: c.vehicle.heroCopy,
          overview: c.vehicle.overview,
          modelPath: c.vehicle.modelPath,
          posterPath: c.vehicle.posterPath,
          images: c.vehicle.images,
        };
        // There is one vehicle: a renamed one (GT26 → GT27) keeps its row instead of leaving the old one behind.
        const existing = await tx.vehicle.findMany({ select: { id: true, slug: true } });
        if (existing.length === 1 && existing[0]!.slug !== c.vehicle.slug) {
          await tx.vehicle.update({ where: { id: existing[0]!.id }, data: { slug: c.vehicle.slug } });
        }
        const vehicle = await tx.vehicle.upsert({
          where: { slug: c.vehicle.slug },
          create: { slug: c.vehicle.slug, ...vehicleData },
          update: vehicleData,
        });
        await tx.hotspot.deleteMany({ where: { vehicleId: vehicle.id } });
        await tx.hotspot.createMany({
          data: c.vehicle.hotspots.map((h, sort) => ({ ...h, sort, vehicleId: vehicle.id })),
        });

        // Add-ons (before variants so fits can be linked)
        const addonIds = new Map<string, string>();
        for (const [sort, a] of c.addons.entries()) {
          const data = { name: a.name, description: a.description, pricePaise: a.pricePaise, sort, active: true };
          const row = await tx.addon.upsert({ where: { slug: a.slug }, create: { slug: a.slug, ...data }, update: data });
          addonIds.set(a.slug, row.id);
        }
        await tx.addon.updateMany({ where: { slug: { notIn: [...addonIds.keys()] } }, data: { active: false } });

        // Variants, liveries, spec sheets, add-on fits
        const variantIds = new Map<string, string>();
        for (const [sort, v] of c.variants.entries()) {
          const data = {
            vehicleId: vehicle.id,
            name: v.name,
            tagline: v.tagline,
            basePricePaise: v.basePricePaise,
            priceConfirmed: v.priceConfirmed,
            gstIncluded: v.gstIncluded ?? null,
            headlineSpecKeys: v.headlineSpecs.map((h) => h.specKey),
            features: v.features,
            heroImage: v.heroImage,
            gallery: v.gallery,
            sort,
            active: true,
          };
          const row = await tx.variant.upsert({ where: { slug: v.slug }, create: { slug: v.slug, ...data }, update: data });
          variantIds.set(v.slug, row.id);

          // Hidden colours are kept (old enquiries name them); the rest is replaced by the file.
          await tx.livery.deleteMany({ where: { variantId: row.id, OR: [{ active: true }, { slug: { in: v.liveries.map((l) => l.slug) } }] } });
          await tx.livery.createMany({ data: v.liveries.map((l, i) => ({ ...l, sort: i, variantId: row.id })) });

          await tx.specGroup.deleteMany({ where: { variantId: row.id } });
          const sv = c.specs.values[v.slug];
          for (const [gi, g] of c.specs.groups.entries()) {
            await tx.specGroup.create({
              data: {
                variantId: row.id,
                key: g.key,
                title: g.title,
                sort: gi,
                items: {
                  create: g.items.map((it, ii) => {
                    const value = sv.values[`${g.key}.${it.key}`];
                    return {
                      key: it.key,
                      label: it.label,
                      unit: it.unit,
                      note: it.note ?? null,
                      value: value === null || value === undefined ? null : String(value),
                      sort: ii,
                    };
                  }),
                },
              },
            });
          }

          await tx.addonFit.deleteMany({ where: { variantId: row.id } });
          await tx.addonFit.createMany({ data: v.addons.map((a) => ({ variantId: row.id, addonId: addonIds.get(a)! })) });
        }
        await tx.variant.updateMany({ where: { slug: { notIn: [...variantIds.keys()] } }, data: { active: false } });

        // Products + compatibility
        const productSlugs: string[] = [];
        for (const p of c.products) {
          const { fits, visible, shippingWeightGrams, dimensionsMm, gstIncluded, ...fields } = p;
          void [shippingWeightGrams, dimensionsMm]; // kept in data/ only, for now
          const rest = { ...fields, gstIncluded: gstIncluded ?? null };
          const row = await tx.product.upsert({
            where: { slug: p.slug },
            create: { ...rest, active: visible ?? true },
            update: { ...rest, active: visible ?? true },
          });
          productSlugs.push(p.slug);
          await tx.productFit.deleteMany({ where: { productId: row.id } });
          await tx.productFit.createMany({ data: fits.map((f) => ({ productId: row.id, variantId: variantIds.get(f)! })) });
        }
        await tx.product.updateMany({ where: { slug: { notIn: productSlugs } }, data: { active: false } });

        // Service types
        for (const [sort, s] of c.service.serviceTypes.entries()) {
          const data = { ...s, sort, active: true };
          await tx.serviceType.upsert({ where: { slug: s.slug }, create: data, update: data });
        }
        await tx.serviceType.updateMany({
          where: { slug: { notIn: c.service.serviceTypes.map((s) => s.slug) } },
          data: { active: false },
        });

        // Locations, resources, blackouts
        for (const l of c.service.locations) {
          const data = {
            name: l.name,
            address: l.address,
            mapUrl: l.mapUrl,
            timezone: l.timezone,
            hours: l.hours,
            slotMinutes: l.slotMinutes,
            minNoticeHours: l.minNoticeHours,
            maxAdvanceDays: l.maxAdvanceDays,
            testRideMinutes: c.service.testRide.durationMinutes,
            rideMinutesConfirmed: Boolean(c.confirmed["testRide|durationMinutes"]),
            active: true,
          };
          const loc = await tx.location.upsert({ where: { slug: l.slug }, create: { slug: l.slug, ...data }, update: data });
          for (const r of l.resources) {
            await tx.resource.upsert({
              where: { locationId_kind: { locationId: loc.id, kind: r.kind } },
              create: { ...r, locationId: loc.id },
              update: { name: r.name, capacity: r.capacity, active: true },
            });
          }
          await tx.blackout.deleteMany({ where: { locationId: loc.id } });
          await tx.blackout.createMany({
            data: l.blackouts.map((b) => ({
              locationId: loc.id,
              startsOn: new Date(`${b.startsOn}T00:00:00Z`),
              endsOn: new Date(`${b.endsOn}T00:00:00Z`),
              resourceKind: b.resourceKind,
              reason: b.reason,
            })),
          });
        }

        // Warranty terms
        for (const w of c.warranty) {
          await tx.warrantyTerm.upsert({ where: { component: w.component }, create: w, update: w });
        }

        // Finance options
        for (const [sort, f] of c.finance.entries()) {
          const { processingFee, ...option } = f;
          void processingFee; // kept in data/ only, for now
          const data = { ...option, sort, active: true };
          await tx.financeOption.upsert({ where: { slug: f.slug }, create: data, update: data });
        }
        await tx.financeOption.updateMany({ where: { slug: { notIn: c.finance.map((f) => f.slug) } }, data: { active: false } });

        // FAQs
        for (const [sort, f] of c.faq.entries()) {
          const data = { ...f, sort, active: true };
          await tx.faq.upsert({ where: { slug: f.slug }, create: data, update: data });
        }
        await tx.faq.updateMany({ where: { slug: { notIn: c.faq.map((f) => f.slug) } }, data: { active: false } });
      },
      { timeout: 60_000, maxWait: 10_000 },
    );

    const counts = {
      variants: await db.variant.count({ where: { active: true } }),
      specItems: await db.specItem.count(),
      addons: await db.addon.count({ where: { active: true } }),
      products: await db.product.count({ where: { active: true } }),
      serviceTypes: await db.serviceType.count({ where: { active: true } }),
      locations: await db.location.count(),
      warrantyTerms: await db.warrantyTerm.count(),
      financeOptions: await db.financeOption.count({ where: { active: true } }),
      faqs: await db.faq.count({ where: { active: true } }),
    };
    console.log(`Seeded in ${Date.now() - t0} ms:`, counts);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  if (e instanceof CatalogueError) console.error(`\n✖ ${e.message}\n\nNothing was written. Fix the data files and run npm run seed again.\n`);
  else console.error(e);
  process.exit(1);
});

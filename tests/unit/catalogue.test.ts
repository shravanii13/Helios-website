/* eslint-disable @typescript-eslint/no-explicit-any -- tests mutate raw JSON fixtures */
import { loadCatalogue } from "@/lib/catalogue/load";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CatalogueError, catalogueFiles, validateCatalogue, type CatalogueFileName } from "@/lib/catalogue/schema";

const dataDir = path.resolve(import.meta.dirname, "../../data");
// A fully filled catalogue: data/ has no parts or add-ons until the team adds real ones.
const filledDir = path.resolve(import.meta.dirname, "../fixtures/datasheet/data");

function raw(dir = filledDir): Record<CatalogueFileName, any> {
  const out = {} as Record<CatalogueFileName, any>;
  for (const f of Object.keys(catalogueFiles) as CatalogueFileName[]) out[f] = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
  return out;
}

function issuesFor(mutate: (d: Record<CatalogueFileName, any>) => void): string[] {
  const d = raw();
  mutate(d);
  try {
    validateCatalogue(d);
  } catch (e) {
    if (e instanceof CatalogueError) return e.issues;
    throw e;
  }
  return [];
}

describe("data/ catalogue", () => {
  it("the committed data files are valid", () => {
    const c = validateCatalogue(raw(dataDir));
    expect(c.variants.length).toBeGreaterThan(0);
    expect(c.vehicle.slug).toBe("gt27");
  });

  it("rejects a negative or fractional price", () => {
    expect(issuesFor((d) => (d["products.json"][0].pricePaise = -100)).join()).toMatch(/products\.json › 0\.pricePaise/);
    expect(issuesFor((d) => (d["addons.json"][0].pricePaise = 99.5)).join()).toMatch(/whole paise/);
  });

  it("lets a variant have no colours and a warranty term no coverage yet", () => {
    expect(issuesFor((d) => ((d["variants.json"][0].liveries = []), (d["warranty.json"][0].coverage = "")))).toEqual([]);
  });

  it("has the three variants with the team's confirmed prices", async () => {
    const { variants } = await loadCatalogue();
    expect(variants.map((v) => [v.name, v.basePricePaise, v.priceConfirmed])).toEqual([
      ["Helios Mining", 72000000, true],
      ["Helios Defence", 78000000, true],
      ["Helios Farm", 65000000, true],
    ]);
  });

  it("ships no invented spec, part, add-on or colour", async () => {
    const c = await loadCatalogue();
    expect(Object.values(c.specs.values).flatMap((v) => Object.values(v.values)).filter((x) => x !== null)).toEqual([]);
    expect([c.products, c.addons, c.variants.flatMap((v) => v.liveries), c.finance.flatMap((f) => f.tenuresMonths)]).toEqual([[], [], [], []]);
    expect(c.warranty.map((w) => w.months)).toEqual(c.warranty.map(() => null));
  });

  it("rejects a spec unit outside the allowed list", () => {
    expect(issuesFor((d) => (d["specs.json"].groups[0].items[1].unit = "hp")).join()).toMatch(/specs\.json › groups\.0\.items\.1\.unit/);
  });

  it("catches add-ons that reference unknown variants or disagree with variants.json", () => {
    expect(issuesFor((d) => d["addons.json"][0].fits.push("variant-z")).join()).toMatch(/unknown variant "variant-z"/);
    expect(issuesFor((d) => (d["variants.json"][0].addons = ["data-logger-kit"])).join()).toMatch(/doesn't list it/);
  });

  it("catches headline specs that aren't on the spec sheet", () => {
    expect(issuesFor((d) => (d["variants.json"][0].headlineSpecs[0].specKey = "powertrain.warp_drive")).join()).toMatch(
      /headline spec "powertrain\.warp_drive"/,
    );
  });

  it("rejects finance rate ranges that are upside down", () => {
    expect(
      issuesFor((d) => {
        d["finance.json"][1].rateMinBps = 1500;
        d["finance.json"][1].rateMaxBps = 900;
      }).join(),
    ).toMatch(/rateMaxBps is below rateMinBps/);
  });

  it("rejects bad opening hours and duplicate slugs", () => {
    expect(issuesFor((d) => (d["service.json"].locations[0].hours.mon = [["18:00", "09:00"]])).join()).toMatch(/open time/);
    expect(issuesFor((d) => (d["faq.json"][1].slug = d["faq.json"][0].slug)).join()).toMatch(/used more than once/);
  });

  it("requires a lead time on pre-order parts", () => {
    expect(issuesFor((d) => (d["products.json"][1].leadTimeDays = null)).join()).toMatch(/pre-order parts need a lead time/);
  });
});

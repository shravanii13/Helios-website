/** "GT27 Catalogue.xlsx": edits, adds and removals, against the frozen fixture data. */
import path from "node:path";
import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { planCatalogue } from "@/lib/datasheet/catalogue-import";
import { buildCatalogueWorkbook, catalogueModel, type CatalogueSheet } from "@/lib/datasheet/catalogue-sheets";
import { readData } from "@/lib/datasheet/workbook";
import type { Data } from "@/lib/datasheet/fields";
import { patchJson, validate } from "@/lib/datasheet/import";
import { applyToFiles } from "@/lib/datasheet/sync";

let data: Data;
let template: ArrayBuffer;
beforeAll(async () => {
  data = await readData(path.resolve(import.meta.dirname, "../fixtures/datasheet/data"));
  template = (await (await buildCatalogueWorkbook(data)).xlsx.writeBuffer()) as ArrayBuffer;
});

/** The exported file as the team would open it, with cells found by header text. */
async function open() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(template);
  const column = (ws: ExcelJS.Worksheet, header: string) => {
    let at = 0;
    ws.getRow(1).eachCell((c, i) => {
      if (c.value === header) at = i;
    });
    if (!at) throw new Error(`no column ${header}`);
    return at;
  };
  /** Sets cells on the row whose `by` column equals `value` (or on the first empty row). */
  const set = (sheet: CatalogueSheet, find: { by: string; value: string } | "new", cells: Record<string, string>) => {
    const ws = wb.getWorksheet(sheet)!;
    let row: ExcelJS.Row | undefined;
    ws.eachRow({ includeEmpty: true }, (r, n) => {
      if (n === 1 || row) return;
      if (find === "new") {
        const blank = [1, 2, 3].every((i) => !r.getCell(i).value);
        if (blank) row = r;
      } else if (String(r.getCell(column(ws, find.by)).value) === find.value) row = r;
    });
    if (!row) throw new Error("row not found");
    for (const [header, value] of Object.entries(cells)) row.getCell(column(ws, header)).value = value;
  };
  return { wb, set };
}

const run = (wb: ExcelJS.Workbook, photos: string[] = [], on: Data = data) => planCatalogue(on, wb, photos, { now: "2026-12-23T00:00:00Z" });
const PART = { by: "SKU", value: "TST-PWR-002" };
type Any = Record<string, unknown> & { slug: string; name: string };

describe("catalogue workbook export", () => {
  it("is prefilled, locks key columns and leaves yellow room for new rows", async () => {
    const { wb } = await open();
    expect(wb.worksheets.map((w) => w.name)).toEqual(["README", "Variants", "Specs", "Colours", "Add-ons and attachments", "Components", "_snapshot"]);
    expect(wb.getWorksheet("_snapshot")!.state).toBe("veryHidden");
    const parts = wb.getWorksheet("Components")!;
    expect(parts.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(parts.getCell("B2").value).toMatch(/^TST-/);
    expect(parts.getCell("B2").protection?.locked).not.toBe(false);
    expect(parts.getCell("C2").protection?.locked).toBe(false);
    expect(parts.getCell("C14").value ?? "").toBe("");
    expect(parts.getCell("C14").protection?.locked).toBe(false);
    const specs = catalogueModel(data)[1]!;
    expect(specs.rows).toHaveLength(38);
  });

  it("changes nothing when loaded back untouched", async () => {
    const p = run((await open()).wb);
    expect([p.changes, p.invalid, p.skipped]).toEqual([[], [], []]);
    expect(p.next).toEqual(data);
  });
});

describe("catalogue workbook import", () => {
  it("edits only confirmed rows, and converts rupees to paise", async () => {
    const { wb, set } = await open();
    set("Components", PART, { "Price (₹)": "2,450", Confirmed: "YES" });
    set("Components", { by: "SKU", value: "TST-PWR-001" }, { "Price (₹)": "1", Confirmed: "NO" });
    const p = run(wb);
    expect(p.invalid).toEqual([]);
    expect(p.next.products[1].pricePaise).toBe(245000);
    expect(p.next.products[0]).toEqual(data.products[0]);
    expect(p.skipped.map((s) => s.reason)).toEqual(["changed, but not Confirmed = YES"]);
  });

  it("fills a TBC spec and marks it confirmed", async () => {
    const tbc = structuredClone(data);
    tbc.specs.values.mining.values["performance.top_speed"] = null;
    template = (await (await buildCatalogueWorkbook(tbc)).xlsx.writeBuffer()) as ArrayBuffer;
    const { wb, set } = await open();
    set("Specs", { by: "Spec", value: "Top speed" }, { Mining: "48", Confirmed: "YES", "Source or note": "bench test" });
    const p = run(wb, [], tbc);
    template = (await (await buildCatalogueWorkbook(data)).xlsx.writeBuffer()) as ArrayBuffer;
    expect(p.changes.map((c) => c.to)).toEqual(["48"]);
    expect(p.next.confirmed["spec|mining|performance.top_speed"].note).toBe("bench test");
  });

  it("clears a spec to TBC when its cell is emptied", async () => {
    const { wb, set } = await open();
    set("Specs", { by: "Spec", value: "Top speed" }, { Mining: "", Confirmed: "YES" });
    expect(run(wb).next.specs.values.mining.values["performance.top_speed"]).toBeNull();
  });

  it("adds a part with a generated SKU, a new category and a photo", async () => {
    const { wb, set } = await open();
    set("Components", "new", { Name: "Jig clamp", Category: "Tools & Jigs", "Price (₹)": "750", "Fits Mining": "YES", "Dimensions (L x W x H mm)": "120x80x40", "Image file name": "clamp.jpg", Confirmed: "YES" });
    const p = run(wb, ["clamp.jpg"]);
    expect(p.invalid).toEqual([]);
    const added = p.next.products.at(-1);
    expect(added).toMatchObject({ sku: "THR-TOO-001", slug: "jig-clamp", name: "Jig clamp", subsystem: "Tools & Jigs", pricePaise: 75000, stock: 0, description: "TBC", fits: ["mining"], dimensionsMm: "120 x 80 x 40" });
    expect(p.images).toEqual([{ file: "clamp.jpg", out: "parts/jig-clamp.webp" }]);
    expect(validate(p.next)).toEqual([]);
  });

  it("rejects bad rows by sheet and row, without adding them", async () => {
    const { wb, set } = await open();
    const part = { Category: "Brakes", "Price (₹)": "100", Confirmed: "YES" };
    set("Components", "new", { ...part, Name: "Drive chain" });
    set("Components", "new", { ...part, Name: "Free", "Price (₹)": "0" });
    set("Components", "new", { ...part, Name: "Negative", "Price (₹)": "-5" });
    set("Components", "new", { ...part, Name: "Half", "Stock quantity": "1.5" });
    set("Components", "new", { ...part, Name: "Copied", SKU: "TST-PWR-001" });
    set("Colours", "new", { "Colour name": "Bad hex", "Hex code": "green", Mining: "YES", Confirmed: "YES" });
    const p = run(wb);
    expect(p.invalid.map((r) => [r.sheet, r.row > 1])).toHaveLength(6);
    const why = p.invalid.map((r) => r.reason).join(" | ");
    for (const expected of [/already exists/, /duplicate SKU/, /hex|colour|#/i, /more than 0/, /whole|integer/i, /negative|below|-5/i]) expect(why).toMatch(expected);
    expect(p.next).toEqual(data);
  });

  it("keeps a blank price as TBC, never 0", async () => {
    const { wb, set } = await open();
    set("Components", "new", { Name: "Unpriced clamp", Category: "Brakes", Confirmed: "YES" });
    set("Components", PART, { "Price (₹)": "", Confirmed: "YES" });
    set("Add-ons and attachments", "new", { Name: "Winch", Mining: "YES", Confirmed: "YES" });
    const p = run(wb);
    expect(p.invalid).toEqual([]);
    expect(p.next.products.at(-1).pricePaise).toBeNull();
    expect(p.next.products[1].pricePaise).toBeNull();
    expect(p.next.addons.at(-1)).toMatchObject({ slug: "winch", pricePaise: null });
    expect(validate(p.next)).toEqual([]);
  });

  it("lists missing images and adds the part with a placeholder", async () => {
    const { wb, set } = await open();
    set("Components", "new", { Name: "Ghost", Category: "Brakes", "Price (₹)": "1", "Image file name": "nope.png", Confirmed: "YES" });
    set("Components", PART, { "Image file name": "also-missing.jpg" });
    const p = run(wb);
    expect(p.missingImages.map((m) => m.file).sort()).toEqual(["also-missing.jpg", "nope.png"]);
    expect(p.invalid).toEqual([]);
    expect(p.next.products.at(-1)).toMatchObject({ name: "Ghost", images: [] });
    expect(p.images).toEqual([]);
  });

  it("changes existing stock only when the row ticks Set stock", async () => {
    const untick = await open();
    untick.set("Components", PART, { "Stock quantity": "99", Confirmed: "YES" });
    const a = run(untick.wb);
    expect(a.next.products[1].stock).toBe(data.products[1].stock);
    expect(a.warnings[0]!.reason).toMatch(/Set stock/);

    const tick = await open();
    tick.set("Components", PART, { "Stock quantity": "99", "Set stock to this value": "YES", Confirmed: "YES" });
    const b = run(tick.wb);
    expect(b.next.products[1].stock).toBe(99);
    expect(b.changes.map((c) => c.to)).toContain("99 (SET)");
  });

  it("shows GST answers only where the sheet says YES or NO", async () => {
    const { wb, set } = await open();
    set("Components", PART, { "Price includes GST": "NO", Confirmed: "YES" });
    set("Components", { by: "SKU", value: "TST-PWR-001" }, { "Price includes GST": "UNKNOWN", Confirmed: "YES" });
    const p = run(wb);
    expect(p.next.products[1].gstIncluded).toBe(false);
    expect(p.next.products[0].gstIncluded).toBeUndefined();
  });


  it("removes parts and add-ons only with Remove = YES and Confirmed = YES", async () => {
    const { wb, set } = await open();
    set("Components", PART, { Remove: "YES", Confirmed: "YES" });
    set("Components", { by: "SKU", value: "TST-PWR-001" }, { Remove: "YES", Confirmed: "" });
    set("Add-ons and attachments", { by: "ID", value: "race-seat" }, { Remove: "YES", Confirmed: "YES" });
    const p = run(wb);
    expect(p.invalid).toEqual([]);
    expect(p.next.products.map((x: Any) => x.slug)).not.toContain("drive-chain-test");
    expect(p.next.products).toHaveLength(data.products.length - 1);
    expect(p.next.addons.map((x: Any) => x.slug)).not.toContain("race-seat");
    expect(p.next.variants.flatMap((v: { addons: string[] }) => v.addons)).not.toContain("race-seat");
    expect(validate(p.next)).toEqual([]);
  });

  it("adds a colour and moves offerings from either sheet", async () => {
    const { wb, set } = await open();
    set("Colours", "new", { "Colour name": "Forest Green", "Hex code": "#2f6b3a", Defence: "YES", "Extra price (₹, 0 if free)": "0", Confirmed: "YES" });
    set("Variants", { by: "ID", value: "farming" }, { "Colour: GT Red": "YES", "Attachment: Race seat upgrade": "YES", "Price includes GST": "YES", Confirmed: "YES" });
    const p = run(wb);
    expect(p.invalid).toEqual([]);
    const [, defence, farming] = p.next.variants;
    expect(defence.liveries.at(-1)).toMatchObject({ slug: "forest-green", swatchHex: "#2F6B3A", pricePaise: 0 });
    expect(farming.liveries.map((l: Any) => l.slug)).toContain("gt-red");
    expect(farming.addons).toContain("race-seat");
    expect(p.next.addons[3].fits).toContain("farming");
    expect(farming.gstIncluded).toBe(true);
  });

  it("can take every colour off a variant, which then shows as coming soon", async () => {
    const { wb, set } = await open();
    set("Variants", { by: "ID", value: "farming" }, { "Colour: Helios Yellow": "NO", "Colour: Asphalt Black": "NO", Confirmed: "YES" });
    const p = run(wb);
    expect(p.invalid).toEqual([]);
    expect(p.next.variants[2].liveries).toEqual([]);
  });

  it("lists an edit made on the site as a conflict and lets you pick the winner", async () => {
    const { wb, set } = await open();
    set("Components", PART, { "Price (₹)": "3000", Confirmed: "YES" });
    const later = structuredClone(data);
    later.products[1].pricePaise = 999900;
    const at = (choose?: "sheet" | "admin") => planCatalogue(later, wb, [], { choose: () => choose });
    const open_ = at();
    expect(open_.conflicts).toMatchObject([{ id: "drive-chain-test:price", now: "9999", sheetValue: "3000" }]);
    expect(open_.next.products[1].pricePaise).toBe(999900);
    expect(at("admin")).toMatchObject({ conflicts: [] });
    expect(at("admin").next.products[1].pricePaise).toBe(999900);
    expect(at("sheet").next.products[1].pricePaise).toBe(300000);
  });

  it("leaves an edit made on the site alone when the sheet didn't touch that value", async () => {
    const { wb, set } = await open();
    set("Components", PART, { "Price (₹)": "3000", Confirmed: "YES" });
    const later = structuredClone(data);
    later.products[1].description = "Rewritten in the admin panel";
    later.products[1].stock = 1;
    const p = planCatalogue(later, wb, []);
    expect(p.conflicts).toEqual([]);
    expect(p.next.products[1]).toMatchObject({ pricePaise: 300000, stock: 1, description: "Rewritten in the admin panel" });
    // The data files get the sheet's change, not the admin's.
    const files = applyToFiles(data, later, p.next);
    expect(files.products[1]).toMatchObject({ pricePaise: 300000, stock: data.products[1].stock, description: data.products[1].description });
  });
});

describe("writing the JSON back", () => {
  it("removes and appends list entries without reformatting the others", () => {
    const source = '[\n  { "slug": "a", "fits": ["x", "y"] },\n  { "slug": "b", "fits": ["x"] },\n  { "slug": "c", "fits": ["y"] }\n]\n';
    const before = JSON.parse(source);
    const after = [before[0], before[2], { slug: "d", fits: [] }, { slug: "e", fits: [] }];
    const out = patchJson(source, before, after);
    expect(JSON.parse(out)).toEqual(after);
    expect(out).toContain('{ "slug": "a", "fits": ["x", "y"] }');
    expect(out).toContain('{ "slug": "c", "fits": ["y"] }');
  });
});

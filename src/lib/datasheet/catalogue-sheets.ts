/**
 * "GT27 Catalogue.xlsx": one row per thing (variant, spec, colour, add-on, part),
 * prefilled with what the site has now. This file says what each sheet holds; the
 * export prints it and the import compares against it.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- works on raw data/*.json */
import ExcelJS from "exceljs";
import { SUBSYSTEMS, subsystemLabel } from "../shop/categories";
import type { Data } from "./fields";

export const CATALOGUE_SHEETS = ["Variants", "Specs", "Colours", "Add-ons and attachments", "Components"] as const;
export type CatalogueSheet = (typeof CATALOGUE_SHEETS)[number];
export const SNAPSHOT = "_snapshot";
/** Empty yellow rows left for new items. */
export const NEW_ROWS: Partial<Record<CatalogueSheet, number>> = { Colours: 20, "Add-ons and attachments": 30, Components: 200 };

export type Column = {
  id: string;
  header: string;
  width: number;
  choices?: readonly string[];
  /** A dropdown that also accepts typing. */
  open?: boolean;
  /** Identifies the row; grey and read-only. */
  keyColumn?: boolean;
  hidden?: boolean;
};

export type Row = {
  key: string;
  cells: Record<string, string>;
};

export type SheetModel = { name: CatalogueSheet; columns: Column[]; rows: Row[] };

const YN = ["YES", "NO"] as const;
const YNU = ["YES", "NO", "UNKNOWN"] as const;
const rupees = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));
const num = (n: number | null | undefined) => (n == null ? "" : String(n));
const yn = (b: boolean) => (b ? "YES" : "NO");
const ynu = (b: boolean | undefined) => (b === undefined ? "UNKNOWN" : yn(b));

const key: Column = { id: "key", header: "Key", width: 4, hidden: true };
const confirmed: Column = { id: "confirmed", header: "Confirmed", width: 12, choices: YN };
const remove: Column = { id: "remove", header: "Remove", width: 10, choices: YN };
const setStock: Column = { id: "setStock", header: "Set stock to this value", width: 22, choices: YN };

export function catalogueModel(data: Data): SheetModel[] {
  const variants: any[] = data.variants;
  const variantColumns = (width: number): Column[] => variants.map((v) => ({ id: `v:${v.slug}`, header: v.name, width, choices: YN }));

  // Distinct colours and add-ons, for the columns on the Variants sheet.
  const colours = new Map<string, string>();
  for (const v of variants) for (const l of v.liveries) if (!colours.has(l.slug)) colours.set(l.slug, l.name);

  function row(rowKey: string, entries: [string, string][]): Row {
    const r: Row = { key: rowKey, cells: { key: rowKey } };
    for (const [id, value] of entries) r.cells[id] = value;
    return r;
  }

  const variantSheet: SheetModel = {
    name: "Variants",
    columns: [
      key,
      { id: "id", header: "ID", width: 10, keyColumn: true },
      { id: "name", header: "Name", width: 14, keyColumn: true },
      { id: "tagline", header: "Tagline", width: 40 },
      { id: "description", header: "Description", width: 44 },
      { id: "price", header: "Base price (₹)", width: 16 },
      { id: "gst", header: "Price includes GST", width: 18, choices: YNU },
      ...[...colours].map(([slug, name]) => ({ id: `colour:${slug}`, header: `Colour: ${name}`, width: 18, choices: YN })),
      ...data.addons.map((a: any) => ({ id: `addon:${a.slug}`, header: `Attachment: ${a.name}`, width: 22, choices: YN })),
      { id: "leadTime", header: "Delivery lead time", width: 18 },
      confirmed,
    ],
    rows: variants.map((v) =>
      row(v.slug, [
        ["id", v.slug],
        ["name", v.name],
        ["tagline", v.tagline],
        ["description", v.description ?? ""],
        ["price", rupees(v.basePricePaise)],
        ["gst", ynu(v.gstIncluded)],
        ...[...colours.keys()].map((slug): [string, string] => [`colour:${slug}`, yn(v.liveries.some((l: any) => l.slug === slug))]),
        ...data.addons.map((a: any): [string, string] => [`addon:${a.slug}`, yn(v.addons.includes(a.slug))]),
        ["leadTime", v.deliveryLeadTime ?? ""],
      ]),
    ),
  };

  const specSheet: SheetModel = {
    name: "Specs",
    columns: [
      key,
      { id: "section", header: "Section", width: 24, keyColumn: true },
      { id: "spec", header: "Spec", width: 34, keyColumn: true },
      { id: "unit", header: "Unit", width: 8, keyColumn: true },
      ...variants.map((v) => ({ id: `v:${v.slug}`, header: v.name, width: 20 })),
      { id: "note", header: "Source or note", width: 34 },
      confirmed,
    ],
    rows: data.specs.groups.flatMap((g: any) =>
      g.items.map((it: any) => {
        const specKey = `${g.key}.${it.key}`;
        return row(specKey, [
          ["section", g.title],
          ["spec", it.label],
          ["unit", it.unit ?? ""],
          ...variants.map((v): [string, string] => {
            const value = data.specs.values[v.slug]?.values[specKey];
            return [`v:${v.slug}`, value === null || value === undefined ? "" : String(value)];
          }),
          ["note", ""],
        ]);
      }),
    ),
  };

  // A colour can cost different amounts on different variants: one row per price.
  const groups = new Map<string, { slug: string; livery: any; variants: string[] }>();
  for (const v of variants) {
    for (const l of v.liveries) {
      const id = JSON.stringify([l.slug, l.name, l.swatchHex, l.pricePaise]);
      const g = groups.get(id) ?? { slug: l.slug, livery: l, variants: [] as string[] };
      g.variants.push(v.slug);
      groups.set(id, g);
    }
  }
  const seen = new Map<string, number>();
  const colourSheet: SheetModel = {
    name: "Colours",
    columns: [
      key,
      { id: "id", header: "ID", width: 16, keyColumn: true },
      { id: "name", header: "Colour name", width: 22 },
      { id: "hex", header: "Hex code", width: 12 },
      ...variantColumns(12),
      { id: "price", header: "Extra price (₹, 0 if free)", width: 24 },
      remove,
      confirmed,
    ],
    rows: [...groups.values()]
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .map((g) => {
        const n = (seen.get(g.slug) ?? 0) + 1;
        seen.set(g.slug, n);
        return row(`${g.slug}#${n}`, [
          ["id", g.slug],
          ["name", g.livery.name],
          ["hex", g.livery.swatchHex],
          ...variants.map((v): [string, string] => [`v:${v.slug}`, yn(g.variants.includes(v.slug))]),
          ["price", rupees(g.livery.pricePaise)],
          ["remove", "NO"],
        ]);
      }),
  };

  const addonSheet: SheetModel = {
    name: "Add-ons and attachments",
    columns: [
      key,
      { id: "id", header: "ID", width: 22, keyColumn: true },
      { id: "name", header: "Name", width: 28 },
      { id: "description", header: "Description", width: 44 },
      { id: "price", header: "Price (₹)", width: 14 },
      ...variantColumns(12),
      { id: "stock", header: "Stock", width: 10 },
      setStock,
      { id: "leadTime", header: "Lead time (days)", width: 16 },
      remove,
      confirmed,
    ],
    rows: data.addons.map((a: any) =>
      row(a.slug, [
        ["id", a.slug],
        ["name", a.name],
        ["description", a.description],
        ["price", rupees(a.pricePaise)],
        ...variants.map((v): [string, string] => [`v:${v.slug}`, yn(a.fits.includes(v.slug))]),
        ["stock", num(a.stock)],
        ["leadTime", num(a.leadTimeDays)],
        ["setStock", "NO"],
        ["remove", "NO"],
      ]),
    ),
  };

  const categories = [...new Set([...SUBSYSTEMS.map(([code]) => code as string), ...data.products.map((p: any) => p.subsystem as string)])].map(subsystemLabel);
  const componentSheet: SheetModel = {
    name: "Components",
    columns: [
      key,
      { id: "sku", header: "SKU", width: 16, keyColumn: true },
      { id: "name", header: "Name", width: 30 },
      { id: "category", header: "Category", width: 22, choices: categories, open: true },
      { id: "description", header: "Short description", width: 40 },
      { id: "price", header: "Price (₹)", width: 14 },
      { id: "gst", header: "Price includes GST", width: 18, choices: YNU },
      { id: "stock", header: "Stock quantity", width: 14 },
      setStock,
      ...variantColumns(12).map((c) => ({ ...c, header: `Fits ${c.header}` })),
      { id: "weight", header: "Shipping weight (g)", width: 18 },
      { id: "dimensions", header: "Dimensions (L x W x H mm)", width: 24 },
      { id: "leadTime", header: "Lead time (days)", width: 16 },
      { id: "image", header: "Image file name", width: 24 },
      { id: "visible", header: "Show on site", width: 13, choices: YN },
      remove,
      confirmed,
    ],
    rows: data.products.map((p: any) => {
      return row(p.slug, [
        ["sku", p.sku],
        ["name", p.name],
        ["category", subsystemLabel(p.subsystem)],
        ["description", p.description],
        ["price", rupees(p.pricePaise)],
        ["gst", ynu(p.gstIncluded)],
        ["stock", num(p.stock)],
        ["setStock", "NO"],
        ...variants.map((v): [string, string] => [`v:${v.slug}`, yn(p.fits.includes(v.slug))]),
        ["weight", num(p.shippingWeightGrams)],
        ["dimensions", p.dimensionsMm ?? ""],
        ["leadTime", num(p.leadTimeDays)],
        ["image", p.images[0]?.src.split("/").pop() ?? ""],
        ["visible", yn(p.visible ?? true)],
        ["remove", "NO"],
      ]);
    }),
  };

  return [variantSheet, specSheet, colourSheet, addonSheet, componentSheet];
}

const README: [string, string][] = [
  ["GT27 Catalogue", "What the sales site has today, for the team to correct, add to and remove from."],
  ["1", 'Save a copy as "GT27 Catalogue-filled.xlsx" in the data-sheets folder and fill the copy.'],
  ["2", "Fill only yellow cells. Grey cells identify the row and are read-only."],
  ["3", "Prices are in rupees as plain numbers, e.g. 720000."],
  ["4", "Leave unknown cells empty: the site keeps showing TBC. A price is never read as 0; type 0 only for a colour that is free."],
  ["Stock", "For a new part, Stock quantity is the opening stock. For an existing one it changes only if you also set \"Set stock to this value\" to YES."],
  ["5", "Confirmed = YES means the team has checked everything in that row. Rows without YES change nothing."],
  ["New items", "Use the empty rows on Colours, Add-ons and attachments, and Components. Leave ID / SKU blank. A part needs a name, category and price; a colour needs a name, hex code, price and a variant; an add-on needs a name, price and variant."],
  ["Removing", "Set Remove = YES and Confirmed = YES. Deleting the row does not remove anything. Past orders are kept."],
  ["Photos", 'Put photos in data-sheets/part-photos/ and type the file name, e.g. "a-arm.jpg".'],
  ["Privacy", "Never type passwords, keys, ID numbers, bank or card details, or anything about a customer."],
  ["Loading it back", 'npm run data:import -- "data-sheets/GT27 Catalogue-filled.xlsx"   (a preview; add --apply to save)'],
];

const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
export const YELLOW = "FFFFF2A8";
export const GREY = "FFD9D9D9";

export async function buildCatalogueWorkbook(data: Data): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.created = wb.modified = new Date("2026-01-01T00:00:00Z");

  const readme = wb.addWorksheet("README");
  readme.columns = [{ width: 18 }, { width: 110 }];
  for (const line of README) readme.addRow(line).alignment = { wrapText: true, vertical: "top" };
  readme.getRow(1).font = { bold: true, size: 13 };
  await readme.protect("", {});

  const snapshot: [string, string, string][] = [];
  for (const sheet of catalogueModel(data)) {
    const ws = wb.addWorksheet(sheet.name, { views: [{ state: "frozen", ySplit: 1, xSplit: sheet.name === "Specs" ? 4 : 3 }] });
    ws.columns = sheet.columns.map((c) => ({ header: c.header, key: c.id, width: c.width, hidden: c.hidden }));
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.alignment = { wrapText: true, vertical: "middle" };
    header.eachCell((c) => (c.fill = fill("FF222222")));

    const paint = (cells: Record<string, string>, existing: boolean) => {
      const added = ws.addRow(sheet.columns.map((c) => cells[c.id] ?? ""));
      added.alignment = { wrapText: true, vertical: "top" };
      sheet.columns.forEach((c, i) => {
        const cell = added.getCell(i + 1);
        cell.numFmt = "@";
        if (c.keyColumn) cell.fill = fill(GREY);
        else if (!c.hidden) {
          cell.fill = fill(YELLOW);
          cell.protection = { locked: false };
          if (c.choices && (existing || c.id !== "remove")) {
            cell.dataValidation = { type: "list", allowBlank: true, formulae: [`"${c.choices.join(",")}"`], showErrorMessage: !c.open, error: `Choose: ${c.choices.join(", ")}` };
          }
        }
      });
    };

    for (const r of sheet.rows) {
      // Existing items start as confirmed, so later edits only need the value changed.
      const cells = { ...r.cells, confirmed: sheet.name !== "Variants" && sheet.name !== "Specs" ? "YES" : "" };
      paint(cells, true);
      snapshot.push([sheet.name, r.key, JSON.stringify(cells)]);
    }
    for (let i = 0; i < (NEW_ROWS[sheet.name] ?? 0); i++) paint({}, false);
    snapshot.push([sheet.name, "_columns", JSON.stringify(Object.fromEntries(sheet.columns.map((c) => [c.header, c.id])))]);
    await ws.protect("", { autoFilter: true, formatColumns: true, formatRows: true });
  }

  const hidden = wb.addWorksheet(SNAPSHOT, { state: "veryHidden" });
  for (const line of snapshot) hidden.addRow(line);
  await hidden.protect("", {});
  return wb;
}

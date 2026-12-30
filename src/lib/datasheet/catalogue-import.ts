/**
 * Plans a filled "GT27 Catalogue.xlsx": edits, new items and removals.
 * Pure: it never writes. Only rows with Confirmed = YES change anything.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- works on raw data/*.json */
import type ExcelJS from "exceljs";
import { toSubsystem } from "../shop/categories";
import { CATALOGUE_SHEETS, catalogueModel, SNAPSHOT, type CatalogueSheet, type Row } from "./catalogue-sheets";
import { buildFields, type Data, type Field } from "./fields";
import { cellText, validate, type Choose, type Plan, type Problem, type RowRef } from "./import";
import * as P from "./parse";
import type { Removal } from "./sync";

export type Photo = { file: string; out: string };
export type CataloguePlan = Plan & {
  images: Photo[];
  /** Image files named in the sheet that aren't in data-sheets/part-photos/. */
  missingImages: (RowRef & { file: string })[];
  warnings: Problem[];
  removals: Removal[];
};
export type CatalogueOptions = {
  now?: string;
  choose?: Choose;
  /** Slugs and SKUs used by anything in the database, including items taken off the site. */
  reserved?: { slugs: string[]; skus: string[] };
};

type Step = (d: Data) => void;
type Op = {
  ref: RowRef;
  changes: { what: string; from: string; to: string }[];
  /** Phases run in this order across all rows, so list positions stay valid. */
  edit: Step[];
  unlink: Step[];
  link: Step[];
  add: Step[];
  remove: Step[];
  images: Photo[];
  removals: Removal[];
};

const newOp = (ref: RowRef): Op => ({ ref, changes: [], edit: [], unlink: [], link: [], add: [], remove: [], images: [], removals: [] });

type SheetRow = { sheet: CatalogueSheet; row: number; key: string; cells: Record<string, string> };
type Snapshot = { rows: Map<string, Record<string, string>>; columns: Map<string, Record<string, string>> };

const clean = (s: string) => s.replace(/\r\n?/g, "\n").trim();

function readWorkbook(wb: ExcelJS.Workbook): { rows: SheetRow[]; snap: Snapshot } {
  const hidden = wb.getWorksheet(SNAPSHOT);
  if (!hidden) throw new Error('This isn\'t a catalogue workbook. Export one with "npm run data:export-catalogue".');
  const snap: Snapshot = { rows: new Map(), columns: new Map() };
  hidden.eachRow((r) => {
    const [sheet, key, json] = [1, 2, 3].map((i) => cellText(r.getCell(i).value));
    if (key === "_columns") snap.columns.set(sheet!, JSON.parse(json!));
    else snap.rows.set(`${sheet}|${key}`, JSON.parse(json!));
  });

  const rows: SheetRow[] = [];
  for (const sheet of CATALOGUE_SHEETS) {
    const ws = wb.getWorksheet(sheet);
    const ids = snap.columns.get(sheet);
    if (!ws || !ids) throw new Error(`Sheet "${sheet}" is missing. Export a fresh workbook.`);
    const at = new Map<number, string>();
    ws.getRow(1).eachCell((c, i) => {
      const id = ids[cellText(c.value).trim()];
      if (id) at.set(i, id);
    });
    const missing = Object.values(ids).filter((id) => ![...at.values()].includes(id));
    if (missing.length) throw new Error(`Sheet "${sheet}" has lost a column. Export a fresh workbook.`);
    ws.eachRow((r, n) => {
      if (n === 1) return;
      const cells: Record<string, string> = {};
      for (const [i, id] of at) cells[id] = clean(cellText(r.getCell(i).value));
      rows.push({ sheet, row: n, key: cells.key ?? "", cells });
    });
  }
  return { rows, snap };
}

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
function unique(base: string, taken: Set<string>) {
  let out = base;
  for (let n = 2; taken.has(out); n++) out = `${base}-${n}`;
  return out;
}

const forget = (d: Data, prefix: string) => {
  for (const k of Object.keys(d.confirmed)) if (k.startsWith(prefix)) delete d.confirmed[k];
};

const shortText: P.Parser = (raw) => {
  const s = P.text(raw) as string;
  if (s.length > 80) throw new Error("keep it under 80 characters");
  return s;
};
const whole = (unit: string) => P.number(unit, { integer: true });

export function planCatalogue(data: Data, wb: ExcelJS.Workbook, photos: string[], options: CatalogueOptions = {}): CataloguePlan {
  const { now = new Date().toISOString(), choose = () => undefined, reserved = { slugs: [], skus: [] } } = options;
  const { rows, snap } = readWorkbook(wb);
  const { fields } = buildFields(data);
  const byKey = new Map<string, Field>(fields.map((f) => [f.key, f]));
  const model = catalogueModel(data);
  const current = new Map<string, Row>(model.flatMap((s) => s.rows.map((r): [string, Row] => [`${s.name}|${r.key}`, r])));
  const headers = new Map(model.map((s) => [s.name, Object.fromEntries(s.columns.map((c) => [c.id, c.header]))]));

  const plan: CataloguePlan = { changes: [], skipped: [], invalid: [], conflicts: [], untouched: 0, next: data, images: [], missingImages: [], warnings: [], removals: [] };
  const ops: Op[] = [];
  const seen = new Set<string>();

  const variantIndex = (d: Data, slug: string) => d.variants.findIndex((v: any) => v.slug === slug);
  const confirm = (d: Data, key: string, note?: string) => (d.confirmed[key] = { appliedAt: now, ...(note ? { note } : {}) });

  for (const input of rows) {
    const { sheet, cells } = input;
    const isNew = !input.key;
    const label = sheet === "Specs" ? `${cells.section} › ${cells.spec}` : cells.name || cells.sku || cells.id || "";
    const ref: RowRef = { sheet, row: input.row, key: input.key || `new row ${input.row}`, what: label };
    const yes = cells.confirmed?.toUpperCase() === "YES";
    const reject = (reason: string) => plan.invalid.push({ ...ref, reason });
    const skip = (reason: string) => plan.skipped.push({ ...ref, reason });

    // Every image named is reported, confirmed or not.
    const image = sheet === "Components" ? (cells.image ?? "") : "";
    const named = image && image !== (input.key ? current.get(`${sheet}|${input.key}`)?.cells.image : "");
    if (named && !photos.includes(image)) plan.missingImages.push({ ...ref, file: image });

    if (isNew) {
      if (!Object.entries(cells).some(([id, v]) => v && id !== "confirmed")) continue;
      if (cells.sku && (data.products.some((p: any) => p.sku === cells.sku) || reserved.skus.includes(cells.sku))) reject(`SKU ${cells.sku} is already used (duplicate SKU)`);
      else if (cells.sku || cells.id) reject("leave the ID / SKU blank for a new item");
      else if (!cells.name) reject("a new item needs a name");
      else if (!yes) skip("new, but not Confirmed = YES");
      else {
        try {
          ops.push(newItem(sheet, cells, ref));
        } catch (e) {
          reject((e as Error).message);
        }
      }
      continue;
    }

    const id = `${sheet}|${input.key}`;
    const before = snap.rows.get(id);
    const latest = current.get(id);
    if (!before) {
      reject("unknown Key: the row was added or its hidden Key edited");
      continue;
    }
    if (seen.has(id)) {
      reject(cells.sku ? `duplicate SKU ${cells.sku}: this row appears twice` : "this row appears twice");
      continue;
    }
    seen.add(id);
    const changed = Object.keys(cells).filter((c) => !["key", "confirmed", "setStock"].includes(c) && cells[c] !== clean(before[c] ?? ""));
    const removing = cells.remove?.toUpperCase() === "YES";
    if (!latest) {
      if (removing || changed.length) skip("no longer on the site");
      else plan.untouched++;
      continue;
    }
    if (!yes) {
      if (changed.length) skip("changed, but not Confirmed = YES");
      else plan.untouched++;
      continue;
    }

    const op = newOp(ref);
    try {
      if (removing) removal(op, sheet, input.key, latest);
      else editRow(op, sheet, input.key, cells, before, latest, changed);
    } catch (e) {
      reject((e as Error).message);
      continue;
    }
    if (op.changes.length) ops.push(op);
    else plan.untouched++;
  }

  function removal(op: Op, sheet: CatalogueSheet, key: string, latest: Row) {
    if (sheet === "Add-ons and attachments") {
      op.remove.push((d) => {
        d.addons = d.addons.filter((a: any) => a.slug !== key);
        for (const v of d.variants) v.addons = v.addons.filter((s: string) => s !== key);
        forget(d, `addon:${key}|`);
      });
    } else if (sheet === "Components") {
      op.remove.push((d) => {
        d.products = d.products.filter((p: any) => p.slug !== key);
        forget(d, `product:${key}|`);
      });
    } else if (sheet === "Colours") {
      const slug = latest.cells.id!;
      for (const v of data.variants.filter((x: any) => latest.cells[`v:${x.slug}`] === "YES")) {
        op.remove.push((d) => {
          const target = d.variants[variantIndex(d, v.slug)];
          target.liveries = target.liveries.filter((l: any) => l.slug !== slug);
          forget(d, `livery:${v.slug}:${slug}|`);
        });
      }
    } else throw new Error("this can't be removed from the sheet");
    op.changes.push({ what: `${op.ref.what} (${sheet})`, from: "on the site", to: "REMOVED" });
    const kind = sheet === "Components" ? "part" : sheet === "Colours" ? "colour" : "addon";
    const variants = data.variants.filter((v: any) => latest.cells[`v:${v.slug}`] === "YES").map((v: any) => v.slug);
    op.removals.push({ kind, slug: sheet === "Colours" ? latest.cells.id! : key, name: op.ref.what, ...(kind === "colour" ? { variants } : {}) });
  }

  function editRow(op: Op, sheet: CatalogueSheet, key: string, cells: Record<string, string>, before: Record<string, string>, latest: Row, edits: string[]) {
    let changed = edits;
    const title = (col: string) => `${op.ref.what} › ${headers.get(sheet)![col] ?? col}`;
    const note = cells.note || undefined;
    const movedOn = (col: string) => latest.cells[col] !== clean(before[col] ?? "") && latest.cells[col] !== cells[col];
    /** Columns where the value now on the site wins (or nobody has chosen yet). */
    const kept = new Set<string>();
    const clash = (col: string) => {
      const id = `${key}:${col}`;
      const winner = choose(id);
      if (winner === "sheet") return;
      kept.add(col);
      if (winner !== "admin") plan.conflicts.push({ ...op.ref, what: title(col), id, atExport: clean(before[col] ?? ""), now: latest.cells[col] ?? "", sheetValue: cells[col] ?? "" });
    };
    const setStock = cells.setStock?.toUpperCase() === "YES";
    for (const col of changed) if (col !== "note" && col !== "stock" && movedOn(col)) clash(col);
    if (setStock && movedOn("stock")) clash("stock");
    changed = changed.filter((c) => !kept.has(c));

    /** Writes through the same field the first data sheet uses. */
    const viaField = (col: string, fieldKey: string, parse?: P.Parser, clearable = false) => {
      const field = byKey.get(fieldKey);
      if (!field || kept.has(col)) return;
      const value = cells[col] ?? "";
      const edited = changed.includes(col) && value !== latest.cells[col];
      if (!edited) return;
      if (value === "" && !clearable) throw new Error(`${headers.get(sheet)![col]} can't be left empty`);
      const parsed = value === "" ? null : (parse ?? field.parse)(value);
      op.edit.push((d) => {
        field.set(d, parsed);
        if (value === "") delete d.confirmed[fieldKey];
        else confirm(d, fieldKey, note);
      });
      op.changes.push({ what: title(col), from: latest.cells[col] ?? "", to: value || "(TBC)" });
    };

    /** Stock is live: written only when the row asks for it. */
    const stockColumn = (fieldKey: string) => {
      const field = byKey.get(fieldKey);
      if (kept.has("stock")) return;
      if (setStock) {
        const value = cells.stock ?? "";
        if (value === "") throw new Error("Set stock is YES but there is no stock value");
        const parsed = whole("")(value) as number;
        if (value !== latest.cells.stock) {
          op.edit.push((d) => {
            field!.set(d, parsed);
            confirm(d, fieldKey, note);
          });
          op.changes.push({ what: title("stock"), from: latest.cells.stock ?? "", to: `${value} (SET)` });
          return;
        }
      } else if (changed.includes("stock") && cells.stock !== latest.cells.stock) {
        plan.warnings.push({ ...op.ref, reason: `stock stays ${latest.cells.stock || "(none)"}: set "Set stock to this value" to YES to change it` });
        return;
      }
    };

    /** For values the first data sheet doesn't have. Empty (or UNKNOWN) removes them. */
    const direct = (col: string, target: (d: Data) => any, prop: string, parse: P.Parser, confirmKey: string) => {
      if (!changed.includes(col) || cells[col] === latest.cells[col]) return;
      const value = cells[col] ?? "";
      const unknown = value === "" || value.toUpperCase() === "UNKNOWN";
      const parsed = unknown ? undefined : parse(value);
      op.edit.push((d) => {
        if (unknown) {
          delete target(d)[prop];
          delete d.confirmed[confirmKey];
        } else {
          target(d)[prop] = parsed;
          confirm(d, confirmKey);
        }
      });
      op.changes.push({ what: title(col), from: latest.cells[col] ?? "", to: value || "(TBC)" });
    };

    /** A YES/NO tick: offers or withdraws a colour or attachment on a variant. */
    const tick = (col: string, apply: (on: boolean) => void) => {
      if (!changed.includes(col) || cells[col] === latest.cells[col]) return;
      const on = P.yesNo(cells[col] ?? "") as boolean;
      apply(on);
      op.changes.push({ what: title(col), from: latest.cells[col] ?? "", to: cells[col]! });
    };

    if (sheet === "Variants") {
      const at = (d: Data) => d.variants[variantIndex(d, key)];
      viaField("tagline", `variant|${key}|tagline`);
      viaField("price", `variant|${key}|price`, undefined, true);
      direct("description", at, "description", P.text, `variant|${key}|description`);
      direct("gst", at, "gstIncluded", P.yesNo, `variant|${key}|gst`);
      direct("leadTime", at, "deliveryLeadTime", shortText, `variant|${key}|leadTime`);
      for (const col of Object.keys(cells)) {
        const [kind, slug] = col.split(":") as [string, string];
        if (kind === "colour") tick(col, (on) => (on ? op.link.push((d) => offerColour(d, key, slug)) : op.unlink.push((d) => dropColour(d, key, slug))));
        if (kind === "addon") tick(col, (on) => (on ? op.link : op.unlink).push((d) => setAttachment(d, slug, key, on)));
      }
    } else if (sheet === "Specs") {
      for (const v of data.variants) {
        const field = byKey.get(`spec|${v.slug}|${key}`)!;
        viaField(`v:${v.slug}`, field.key, field.unit ? P.number(field.unit) : shortText, true);
      }
    } else if (sheet === "Colours") {
      const slug = latest.cells.id!;
      const offered = data.variants.filter((v: any) => latest.cells[`v:${v.slug}`] === "YES");
      for (const v of offered) for (const part of ["name", "hex", "price"]) viaField(part, `livery:${v.slug}:${slug}|${part}`, undefined, part === "price");
      for (const v of data.variants) {
        tick(`v:${v.slug}`, (on) => {
          if (!on) return op.unlink.push((d) => dropColour(d, v.slug, slug));
          const price = cells.price ? (P.rupees(cells.price) as number) : null;
          return op.link.push((d) => {
            offerColour(d, v.slug, slug);
            d.variants[variantIndex(d, v.slug)].liveries.find((l: any) => l.slug === slug).pricePaise = price;
            if (price !== null) confirm(d, `livery:${v.slug}:${slug}|price`);
          });
        });
      }
    } else if (sheet === "Add-ons and attachments") {
      const at = (d: Data) => d.addons.find((a: any) => a.slug === key);
      for (const col of ["name", "description", "price"]) viaField(col, `addon:${key}|${col}`, undefined, col === "price");
      stockColumn(`addon:${key}|stock`);
      direct("leadTime", at, "leadTimeDays", whole("days"), `addon:${key}|leadTime`);
      for (const v of data.variants) tick(`v:${v.slug}`, (on) => (on ? op.link : op.unlink).push((d) => setAttachment(d, key, v.slug, on)));
      // The row's ticks are its "fits" value: confirming the row confirms them.
      const fitsKey = `addon:${key}|fits`;
      const ticked = data.variants.some((v: any) => changed.includes(`v:${v.slug}`));
      if (ticked && !data.variants.some((v: any) => kept.has(`v:${v.slug}`))) op.edit.push((d) => confirm(d, fitsKey));
    } else if (sheet === "Components") {
      const at = (d: Data) => d.products.find((p: any) => p.slug === key);
      viaField("name", `product:${key}|name`);
      viaField("category", `product:${key}|subsystem`);
      viaField("description", `product:${key}|description`);
      viaField("price", `product:${key}|pricePaise`, undefined, true);
      stockColumn(`product:${key}|stock`);
      viaField("leadTime", `product:${key}|leadTimeDays`, (raw) => whole("days")(raw), true);
      viaField("visible", `product:${key}|visible`);
      direct("gst", at, "gstIncluded", P.yesNo, `product:${key}|gst`);
      direct("weight", at, "shippingWeightGrams", whole("g"), `product:${key}|shippingWeightGrams`);
      direct("dimensions", at, "dimensionsMm", (raw) => dimensions(String(raw)), `product:${key}|dimensions`);

      // Fits is three tick columns but one value: only the ticks that changed are applied.
      const fitsKey = `product:${key}|fits`;
      const moved = data.variants.filter((v: any) => changed.includes(`v:${v.slug}`) && cells[`v:${v.slug}`] !== latest.cells[`v:${v.slug}`]);
      if (moved.length) {
        const ticks = moved.map((v: any) => [v.slug as string, P.yesNo(cells[`v:${v.slug}`] ?? "") as boolean] as const);
        op.edit.push((d) => {
          const p = at(d);
          for (const [slug, on] of ticks) p.fits = on ? [...new Set([...p.fits, slug])] : p.fits.filter((s: string) => s !== slug);
          confirm(d, fitsKey);
        });
        op.changes.push({ what: `${op.ref.what} › Fits`, from: list(latest.cells), to: list(cells) });
      }

      if (changed.includes("image") && cells.image !== latest.cells.image) {
        const file = cells.image ?? "";
        const name = latest.cells.name!;
        if (file && !hasPhoto(file)) plan.warnings.push({ ...op.ref, reason: `image "${file}" is missing: the current picture stays` });
        else {
          if (file) op.images.push({ file, out: `parts/${key}.webp` });
          op.edit.push((d) => {
            at(d).images = file ? [{ src: `/parts/${key}.webp`, alt: at(d).name || name }] : [];
          });
          op.changes.push({ what: title("image"), from: latest.cells.image ?? "", to: file || "(no photo)" });
        }
      }
    }
  }

  function list(cells: Record<string, string>) {
    return data.variants.filter((v: any) => cells[`v:${v.slug}`]?.toUpperCase() === "YES").map((v: any) => v.name).join(", ") || "none";
  }

  function dimensions(raw: string) {
    const parts = raw.toLowerCase().replace(/mm/g, "").split(/[x×*]/).map((s) => s.trim());
    if (parts.length !== 3 || parts.some((s) => !/^\d+(\.\d+)?$/.test(s))) throw new Error('dimensions: use "L x W x H" in mm, e.g. 120 x 80 x 40');
    return parts.join(" x ");
  }

  /** false = not there yet (listed, not fatal). A path instead of a name is an error. */
  function hasPhoto(file: string) {
    if (!/^[^\\/]+\.(jpe?g|png|webp)$/i.test(file)) throw new Error("image: type just the file name (jpg, png or webp)");
    return photos.includes(file);
  }

  function offerColour(d: Data, variant: string, slug: string) {
    const target = d.variants[variantIndex(d, variant)];
    if (target.liveries.some((l: any) => l.slug === slug)) return;
    for (const v of data.variants) {
      // Copy the colour from a variant that has it today.
      const source = v.liveries.find((l: any) => l.slug === slug);
      if (!source) continue;
      const edited = d.variants[variantIndex(d, v.slug)].liveries.find((l: any) => l.slug === slug);
      target.liveries.push(structuredClone(edited ?? source));
      for (const part of ["name", "hex", "price"]) {
        const known = d.confirmed[`livery:${v.slug}:${slug}|${part}`];
        if (known) d.confirmed[`livery:${variant}:${slug}|${part}`] = known;
      }
      return;
    }
  }
  function dropColour(d: Data, variant: string, slug: string) {
    const target = d.variants[variantIndex(d, variant)];
    target.liveries = target.liveries.filter((l: any) => l.slug !== slug);
    forget(d, `livery:${variant}:${slug}|`);
  }
  function setAttachment(d: Data, addon: string, variant: string, on: boolean) {
    const a = d.addons.find((x: any) => x.slug === addon);
    const v = d.variants[variantIndex(d, variant)];
    if (!a) return;
    a.fits = on ? [...new Set([...a.fits, variant])] : a.fits.filter((s: string) => s !== variant);
    v.addons = on ? [...new Set([...v.addons, addon])] : v.addons.filter((s: string) => s !== addon);
  }

  function newItem(sheet: CatalogueSheet, cells: Record<string, string>, ref: RowRef): Op {
    const op = newOp(ref);
    const need = (col: string, what: string) => {
      if (!cells[col]) throw new Error(`a new ${what} needs a ${col === "hex" ? "hex code" : col}`);
      return cells[col]!;
    };
    const optional = <T,>(col: string, parse: (s: string) => T): T | undefined => {
      const s = cells[col];
      return s && s.toUpperCase() !== "UNKNOWN" ? parse(s) : undefined;
    };
    const chosen = data.variants.filter((v: any) => cells[`v:${v.slug}`] && (P.yesNo(cells[`v:${v.slug}`]!) as boolean)).map((v: any) => v.slug as string);
    const sameName = (name: string) => name.toLowerCase() === (P.label(cells.name!) as string).toLowerCase();
    const name = P.label(cells.name!) as string;

    if (sheet === "Colours") {
      if (data.variants.some((v: any) => v.liveries.some((l: any) => sameName(l.name)))) throw new Error("a colour with this name already exists; tick variants on its row");
      const hex = P.hex(need("hex", "colour")) as string;
      const price = optional("price", (s) => P.rupees(s) as number) ?? null;
      if (!chosen.length) throw new Error("say which variants offer it (YES)");
      op.add.push((d) => {
        const slug = unique(slugify(name), new Set(d.variants.flatMap((v: any) => v.liveries.map((l: any) => l.slug))));
        for (const s of chosen) {
          d.variants[variantIndex(d, s)].liveries.push({ slug, name, swatchHex: hex, materials: { body_paint: hex }, pricePaise: price });
          for (const part of price === null ? ["name", "hex"] : ["name", "hex", "price"]) confirm(d, `livery:${s}:${slug}|${part}`);
        }
      });
    } else if (sheet === "Add-ons and attachments") {
      if (data.addons.some((a: any) => sameName(a.name))) throw new Error("an add-on with this name already exists");
      const price = optional("price", (s) => P.rupees(s) as number) ?? null;
      if (!chosen.length) throw new Error("say which variants it fits (YES)");
      const stock = optional("stock", (s) => whole("")(s) as number);
      const leadTimeDays = optional("leadTime", (s) => whole("days")(s) as number);
      op.add.push((d) => {
        const slug = unique(slugify(name), new Set([...reserved.slugs, ...d.addons.map((a: any) => a.slug)]));
        d.addons.push({ slug, name, description: cells.description || "TBC", pricePaise: price, fits: chosen, ...(stock !== undefined ? { stock } : {}), ...(leadTimeDays !== undefined ? { leadTimeDays } : {}) });
        for (const s of chosen) d.variants[variantIndex(d, s)].addons.push(slug);
        for (const part of ["name", "description", "price", "fits"]) if (part !== "price" || price !== null) confirm(d, `addon:${slug}|${part}`);
      });
    } else if (sheet === "Components") {
      if (data.products.some((p: any) => sameName(p.name))) throw new Error("a part with this name already exists");
      const category = toSubsystem(need("category", "part"), data.products.map((p: any) => p.subsystem));
      const price = optional("price", (s) => P.rupees(s) as number) ?? null;
      const stock = optional("stock", (s) => whole("")(s) as number) ?? 0;
      const leadTimeDays = optional("leadTime", (s) => whole("days")(s) as number) ?? null;
      const gstIncluded = optional("gst", (s) => P.yesNo(s) as boolean);
      const shippingWeightGrams = optional("weight", (s) => whole("g")(s) as number);
      const dimensionsMm = optional("dimensions", dimensions);
      const visible = optional("visible", (s) => P.yesNo(s) as boolean) ?? true;
      let image = cells.image ?? "";
      if (image && !hasPhoto(image)) {
        plan.warnings.push({ ...ref, reason: `image "${image}" is missing: added with a placeholder` });
        image = "";
      }
      // Slugs and SKUs are settled now so the photo can be named after the part.
      const slug = unique(slugify(name), new Set([...reserved.slugs, ...data.products.map((p: any) => p.slug), ...ops.map((o) => o.ref.key)]));
      const prefix = `THR-${(category.replace(/[^A-Za-z]/g, "").slice(0, 3) || "PRT").toUpperCase()}`;
      const taken = new Set<string>([...reserved.skus, ...data.products.map((p: any) => p.sku), ...ops.flatMap((o) => o.changes.map((c) => c.to))]);
      let n = 1;
      const code = () => `${prefix}-${String(n).padStart(3, "0")}`;
      while (taken.has(code()) || data.products.some((p: any) => p.partNumber === code())) n++;
      const sku = code();
      op.ref = { ...ref, key: slug };
      if (image) op.images.push({ file: image, out: `parts/${slug}.webp` });
      op.add.push((d) => {
        d.products.push({
          sku,
          partNumber: sku,
          slug,
          name,
          description: cells.description || "TBC",
          subsystem: category,
          pricePaise: price,
          stock,
          leadTimeDays,
          preorder: "NONE",
          fits: chosen,
          images: image ? [{ src: `/parts/${slug}.webp`, alt: name }] : [],
          specs: [],
          ...(gstIncluded !== undefined ? { gstIncluded } : {}),
          ...(shippingWeightGrams !== undefined ? { shippingWeightGrams } : {}),
          ...(dimensionsMm ? { dimensionsMm } : {}),
          ...(visible ? {} : { visible }),
        });
        for (const part of ["name", "sku", "partNumber", "description", "subsystem", "pricePaise", "stock", "fits", "visible"]) if (part !== "pricePaise" || price !== null) confirm(d, `product:${slug}|${part}`);
      });
      op.changes.push({ what: `${name} › SKU`, from: "", to: sku });
      if (price === null) plan.warnings.push({ ...ref, reason: "no price yet: shown as TBC and can't be bought" });
    } else throw new Error("new rows aren't allowed on this sheet");

    op.changes.unshift({ what: `${name} (${sheet})`, from: "", to: "NEW" });
    return op;
  }

  const before = validate(data);
  if (before.length) throw new Error(`data/ is already invalid:\n  ${before.join("\n  ")}`);

  const build = (list: Op[]) => {
    const next = structuredClone(data);
    for (const op of list) for (const step of op.edit) step(next);
    for (const phase of ["unlink", "link", "add", "remove"] as const) for (const op of list) for (const step of op[phase]) step(next);
    return next;
  };

  // Add rows one at a time, keeping only those the site's zod schemas accept.
  const accepted: Op[] = [];
  for (const op of ops) {
    const issues = validate(build([...accepted, op]));
    if (issues.length) plan.invalid.push({ ...op.ref, reason: issues.map((i) => i.slice(i.indexOf(": ") + 2)).join("; ") });
    else accepted.push(op);
  }

  plan.next = build(accepted);
  plan.changes = accepted.flatMap((op) => op.changes.map((c) => ({ ...op.ref, ...c })));
  plan.images = accepted.flatMap((op) => op.images);
  plan.removals = accepted.flatMap((op) => op.removals);
  return plan;
}

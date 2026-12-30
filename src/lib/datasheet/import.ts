/**
 * Plans and applies a filled workbook. planImport() is pure: it never writes.
 * Only rows with Confirmed = YES and a NEW VALUE change anything.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- works on raw data/*.json */
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type ExcelJS from "exceljs";
import { applyEdits, modify, findNodeAtLocation, parseTree } from "jsonc-parser";
import { CatalogueError, validateCatalogue, type CatalogueFileName } from "../catalogue/schema";
import { shippingSchema } from "../shop/shipping";
import { buildFields, FILES, SHEETS, type Data, type Field, type FileKey } from "./fields";
import { COLUMNS } from "./workbook";
import type { Cell } from "./parse";
import { identity } from "./sync";

export type RowRef = { sheet: string; row: number; key: string; what: string };
export type Change = RowRef & { from: string; to: string };
export type Problem = RowRef & { reason: string };
/** The site and the sheet both changed the same value since the export. */
export type Conflict = RowRef & { id: string; atExport: string; now: string; sheetValue: string };
export type Choose = (id: string) => "sheet" | "admin" | undefined;
export type Plan = { changes: Change[]; skipped: Problem[]; invalid: Problem[]; conflicts: Conflict[]; untouched: number; next: Data };

type InputRow = RowRef & { current: string; unit: string; value: Cell | null; note: string; confirmed: string };

function cellValue(v: ExcelJS.CellValue): Cell | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "object" || v instanceof Date) return v;
  if ("richText" in v) return v.richText.map((t) => t.text).join("");
  if ("hyperlink" in v) return String(v.text);
  if ("result" in v) return (v.result as Cell) ?? null;
  return null;
}
export const cellText = (v: ExcelJS.CellValue) => String(cellValue(v) ?? "").replace(/\r\n?/g, "\n");

function readRows(wb: ExcelJS.Workbook): InputRow[] {
  const rows: InputRow[] = [];
  for (const sheet of SHEETS) {
    const ws = wb.getWorksheet(sheet);
    if (!ws) continue;
    const col = new Map<string, number>();
    ws.getRow(1).eachCell((c, i) => col.set(cellText(c.value).trim(), i));
    for (const needed of [COLUMNS.key, COLUMNS.current, COLUMNS.next, COLUMNS.confirmed]) {
      if (!col.has(needed)) throw new Error(`Sheet "${sheet}" has no "${needed}" column. Export a fresh template.`);
    }
    ws.eachRow((r, n) => {
      if (n === 1) return;
      const get = (name: string) => (col.has(name) ? r.getCell(col.get(name)!).value : null);
      const key = cellText(get(COLUMNS.key)).trim();
      const value = cellValue(get(COLUMNS.next));
      rows.push({
        sheet,
        row: n,
        key,
        what: key,
        current: cellText(get(COLUMNS.current)),
        unit: cellText(get(COLUMNS.unit)).trim(),
        value: typeof value === "string" && !value.trim() ? null : value,
        note: cellText(get(COLUMNS.note)).trim(),
        confirmed: cellText(get(COLUMNS.confirmed)).trim().toUpperCase(),
      });
    });
  }
  return rows;
}

export function validate(d: Data): string[] {
  const issues: string[] = [];
  const raw = Object.fromEntries(FILES.filter((f) => f !== "shipping").map((f) => [`${f}.json`, d[f]])) as Record<CatalogueFileName, unknown>;
  try {
    validateCatalogue(raw);
  } catch (e) {
    if (!(e instanceof CatalogueError)) throw e;
    issues.push(...e.issues);
  }
  const ship = shippingSchema.safeParse(d.shipping);
  if (!ship.success) issues.push(...ship.error.issues.map((i) => `shipping.json › ${i.path.join(".")}: ${i.message}`));
  return issues;
}

type Pending = { field: Field; input: InputRow; value: unknown; ref: RowRef };

function applyAll(data: Data, pending: Pending[], now: string): Data {
  const next = structuredClone(data);
  for (const p of pending) {
    p.field.set(next, p.value);
    next.confirmed[p.field.key] = { appliedAt: now, ...(p.input.note ? { note: p.input.note } : {}) };
  }
  return next;
}

const matches = (issue: string, prefix: string) => issue.startsWith(`${prefix}.`) || issue.startsWith(`${prefix}:`);

export function planImport(data: Data, wb: ExcelJS.Workbook, now = new Date().toISOString(), choose: Choose = () => undefined): Plan {
  const conflicts: Conflict[] = [];
  const { fields } = buildFields(data);
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const skipped: Problem[] = [];
  const invalid: Problem[] = [];
  let pending: Pending[] = [];
  let untouched = 0;
  const seen = new Set<string>();

  for (const input of readRows(wb)) {
    const field = byKey.get(input.key);
    const ref: RowRef = {
      sheet: input.sheet,
      row: input.row,
      key: input.key,
      what: field ? [field.variant, field.item, field.field].filter(Boolean).join(" › ") : input.key,
    };
    const hasValue = input.value !== null;
    if (!hasValue) {
      if (input.confirmed === "YES" && field && !field.infoOnly && field.status !== "CONFIRMED") skipped.push({ ...ref, reason: "Confirmed = YES but NEW VALUE is blank" });
      else untouched++;
      continue;
    }
    if (input.confirmed !== "YES") {
      skipped.push({ ...ref, reason: "not Confirmed = YES" });
      continue;
    }
    if (!field) invalid.push({ ...ref, reason: "unknown Key: the row was added or its Key edited" });
    else if (seen.has(input.key)) invalid.push({ ...ref, reason: "this Key appears twice" });
    else if (field.infoOnly) skipped.push({ ...ref, reason: field.infoOnly });
    else if (input.unit === field.unit && input.current !== field.current && String(input.value) !== field.current && choose(input.key) !== "sheet") {
      if (choose(input.key) === "admin") skipped.push({ ...ref, reason: "kept the value now on the site" });
      else conflicts.push({ ...ref, id: input.key, atExport: input.current, now: field.current, sheetValue: String(input.value) });
    } else if (field.status === "CONFIRMED" && choose(input.key) !== "sheet") skipped.push({ ...ref, reason: "already confirmed; edit data/*.json to correct it" });
    else if (input.unit !== field.unit) invalid.push({ ...ref, reason: `wrong unit "${input.unit}": expected "${field.unit}"` });
    else {
      try {
        pending.push({ field, input, value: field.parse(input.value!), ref });
      } catch (e) {
        invalid.push({ ...ref, reason: (e as Error).message });
      }
    }
    seen.add(input.key);
  }

  const before = validate(data);
  if (before.length) throw new CatalogueError(before);

  // Run the site's zod schemas over the result and drop the rows they object to.
  for (;;) {
    const issues = validate(applyAll(data, pending, now));
    if (!issues.length) break;
    let bad = pending.filter((p) => issues.some((i) => p.field.paths.some((prefix) => matches(i, prefix))));
    if (!bad.length) bad = pending.filter((p) => issues.some((i) => p.field.paths.some((prefix) => i.startsWith(prefix.split(" › ")[0]!))));
    if (!bad.length) bad = pending;
    for (const p of bad) {
      const own = issues.filter((i) => p.field.paths.some((prefix) => matches(i, prefix)));
      invalid.push({ ...p.ref, reason: (own.length ? own : issues).map((i) => i.slice(i.indexOf(": ") + 2)).join("; ") });
    }
    pending = pending.filter((p) => !bad.includes(p));
  }

  return {
    changes: pending.map((p) => ({ ...p.ref, from: p.field.current, to: String(p.input.value) })),
    skipped,
    invalid,
    conflicts,
    untouched,
    next: applyAll(data, pending, now),
  };
}

/** Edits only the values that changed, so the hand-formatting of the rest of each file survives. */
export function patchJson(source: string, before: any, after: any): string {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const formattingOptions = { insertSpaces: true, tabSize: 2, eol };
  let out = source;
  const set = (at: (string | number)[], value: unknown) => {
    out = applyEdits(out, modify(out, at, value, { formattingOptions }));
  };
  const id = identity;
  const walk = (a: any, b: any, at: (string | number)[]) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    const objects = a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b);
    if (!objects) return set(at, b);
    if (!Array.isArray(a) || a.length === b.length) {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], [...at, Array.isArray(a) ? Number(k) : k]);
      return;
    }
    // Entries removed and/or added at the end: touch only those, so the rest keeps its layout.
    const wanted = new Set(b.map(id));
    const kept = a.filter((x) => wanted.has(id(x)));
    const inOrder = kept.length > 0 && kept.every((x, i) => id(x) === id(b[i]));
    if (!inOrder || !a.every((x) => x && typeof x === "object")) return set(at, b);
    // modify() reformats the neighbours of a removed or inserted item, so splice the text directly.
    for (let i = a.length - 1; i >= 0; i--) {
      if (wanted.has(id(a[i]))) continue;
      const items = findNodeAtLocation(parseTree(out)!, at)!.children!;
      const end = (n: number) => items[n]!.offset + items[n]!.length;
      const [from, to] = i < items.length - 1 ? [items[i]!.offset, items[i + 1]!.offset] : [end(i - 1), end(i)];
      out = out.slice(0, from) + out.slice(to);
    }
    kept.forEach((x, i) => walk(x, b[i], [...at, i]));
    if (b.length > kept.length) {
      const last = findNodeAtLocation(parseTree(out)!, at)!.children!.at(-1)!;
      const indent = out.slice(out.lastIndexOf("\n", last.offset) + 1, last.offset);
      const pad = /^\s*$/.test(indent) ? indent : "  ";
      const added = b.slice(kept.length).map((x: unknown) => `,${eol}${pad}${JSON.stringify(x, null, 2).replace(/\n/g, eol + pad)}`);
      const after = last.offset + last.length;
      out = out.slice(0, after) + added.join("") + out.slice(after);
    }
  };
  walk(before, after, []);
  return out;
}

/** Backs up the data folder, then writes the changed files. Returns what was written. */
export async function writeData(dataDir: string, backupRoot: string, before: Data, after: Data) {
  const backup = path.join(backupRoot, new Date().toISOString().replace(/[:.]/g, "-"));
  await mkdir(backup, { recursive: true });
  await cp(dataDir, backup, { recursive: true });
  const written: FileKey[] = [];
  for (const f of FILES) {
    if (JSON.stringify(before[f]) === JSON.stringify(after[f])) continue;
    const file = path.join(dataDir, `${f}.json`);
    await writeFile(file, patchJson(await readFile(file, "utf8"), before[f], after[f]));
    written.push(f);
  }
  return { backup, written };
}

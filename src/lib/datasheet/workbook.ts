/** Reads data/*.json and writes the fill-in workbook. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { buildFields, FILES, SHEETS, type Data, type Field, type SheetName } from "./fields";

export async function readData(dir: string): Promise<Data> {
  const data = {} as Data;
  for (const f of FILES) data[f] = JSON.parse(await readFile(path.join(dir, `${f}.json`), "utf8"));
  return data;
}

export const COLUMNS = {
  key: "Key",
  variant: "Variant",
  item: "Item",
  section: "Section",
  field: "Field",
  label: "Label",
  unit: "Unit",
  current: "Current value",
  status: "Status",
  next: "NEW VALUE",
  note: "Source or note",
  confirmed: "Confirmed",
} as const;
type ColumnId = keyof typeof COLUMNS;

const WIDTHS: Record<ColumnId, number> = { key: 26, variant: 11, item: 30, section: 22, field: 40, label: 32, unit: 8, current: 48, status: 12, next: 48, note: 30, confirmed: 12 };
const EDITABLE: ColumnId[] = ["next", "note", "confirmed"];

const columnsFor = (sheet: SheetName): ColumnId[] =>
  sheet === "Specs"
    ? ["key", "variant", "section", "label", "unit", "current", "status", "next", "note", "confirmed"]
    : ["key", "item", "field", "unit", "current", "status", "next", "note", "confirmed"];

const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const YELLOW = fill("FFFFF2A8");
const GREY = fill("FFD9D9D9");

const README: [string, string][] = [
  ["What this is", "Every value on the sales site that is still to be confirmed, for the team to fill in."],
  ["1", 'Save a copy as "thr-data-filled.xlsx" in the data-sheets folder and fill the copy.'],
  ["2", "Type only in the yellow NEW VALUE column, plus Source or note and Confirmed."],
  ["3", "Choose Confirmed = YES only when the team has checked the value. Rows without YES are ignored."],
  ["4", "If you don't know a value, leave NEW VALUE blank."],
  ["5", "To confirm a value shown here as TBC (for example opening hours), type it into NEW VALUE and choose YES."],
  ["6", "Prices are in rupees, e.g. 720000 (not lakh, not paise). Numbers are in the unit shown."],
  ["7", "Lists: one item per line (Alt+Enter) or separated by semicolons."],
  ["8", 'Legal rows: your text replaces the "to be confirmed" shown in the sentence. Type "-" to just remove it.'],
  ["9", "Never type passwords, keys, ID numbers, bank or card details, or anything about a customer."],
  ["Legend: yellow", "Fill this in."],
  ["Legend: grey row", "Already real, or changed on another sheet. Read-only."],
  ["TBC", "To be confirmed. The site shows no figure for it."],
  ["CONFIRMED", "Real data."],
  ["Lenders", "A lender's name appears on the site only if you list it with Confirmed = YES, after it has agreed in writing."],
  ["Not supported here", "Adding or deleting parts, add-ons, colours, services or FAQs. Ask the developer."],
  ["Loading it back", "npm run data:import -- data-sheets/thr-data-filled.xlsx   (a preview; add --apply to save)"],
];

export async function buildWorkbook(data: Data): Promise<ExcelJS.Workbook> {
  const { fields } = buildFields(data);
  const wb = new ExcelJS.Workbook();
  wb.created = wb.modified = new Date("2026-01-01T00:00:00Z");

  const readme = wb.addWorksheet("README");
  readme.columns = [{ width: 22 }, { width: 100 }];
  for (const row of README) readme.addRow(row).alignment = { wrapText: true, vertical: "top" };
  readme.getRow(1).font = { bold: true, size: 13 };
  for (const r of readme.getRows(1, README.length)!) {
    if (r.getCell(1).value === "Legend: yellow") r.getCell(1).fill = YELLOW;
    if (r.getCell(1).value === "Legend: grey row") r.getCell(1).fill = GREY;
  }
  await readme.protect("", {});

  for (const name of SHEETS) {
    const ids = columnsFor(name);
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = ids.map((id) => ({ header: COLUMNS[id], key: id, width: WIDTHS[id] }));
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.eachCell((c) => (c.fill = fill("FF222222")));

    for (const f of fields.filter((x) => x.sheet === name)) addRow(ws, ids, f);
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ids.length } };
    await ws.protect("", { autoFilter: true, formatColumns: true, formatRows: true });
  }
  return wb;
}

function addRow(ws: ExcelJS.Worksheet, ids: ColumnId[], f: Field) {
  const readOnly = f.status === "CONFIRMED" || Boolean(f.infoOnly);
  const values: Partial<Record<ColumnId, string>> = {
    key: f.key,
    variant: f.variant,
    item: f.item,
    section: f.item,
    field: f.field,
    label: f.field,
    unit: f.unit,
    current: f.current,
    status: f.status,
    note: f.infoOnly ?? "",
  };
  const row = ws.addRow(ids.map((id) => values[id] ?? ""));
  row.alignment = { wrapText: true, vertical: "top" };
  ids.forEach((id, i) => {
    const cell = row.getCell(i + 1);
    // Text format stops Excel turning "09:30-17:30" or "2-5" into dates.
    cell.numFmt = "@";
    if (readOnly) cell.fill = GREY;
    else if (id === "next") cell.fill = YELLOW;
    if (!readOnly && EDITABLE.includes(id)) cell.protection = { locked: false };
    const list = (options: readonly string[]) =>
      (cell.dataValidation = { type: "list", allowBlank: true, formulae: [`"${options.join(",")}"`], showErrorMessage: true, error: `Choose: ${options.join(", ")}` });
    if (id === "status") list(["TBC", "CONFIRMED"]);
    if (id === "confirmed" && !readOnly) list(["YES", "NO"]);
    if (id === "next" && !readOnly && f.choices) list(f.choices);
  });
}

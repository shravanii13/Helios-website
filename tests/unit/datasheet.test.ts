/** The Excel round trip, against a frozen copy of the data folder (tests/fixtures/datasheet/data). */
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildFields } from "@/lib/datasheet/fields";
import { planImport, writeData } from "@/lib/datasheet/import";
import { buildWorkbook, COLUMNS, readData } from "@/lib/datasheet/workbook";

const fixture = path.resolve(import.meta.dirname, "../fixtures/datasheet/data");
let dir: string;
let dataDir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "thr-sheet-"));
  dataDir = path.join(dir, "data");
  await cp(fixture, dataDir, { recursive: true });
  // Empty the values these tests fill in: an empty value is "TBC".
  await edit("specs", (d) => {
    for (const k of ["powertrain.motor_peak_power", "powertrain.motor_peak_torque", "performance.top_speed"]) d.values.mining.values[k] = null;
    d.values.defence.values["performance.top_speed"] = null;
  });
  await edit("products", (d) => d.forEach((p: { pricePaise: number | null }) => (p.pricePaise = null)));
  await edit("finance", (d) => Object.assign(d[1], { rateMinBps: null, rateMaxBps: null }));
});

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- edits raw JSON */
async function edit(name: string, change: (d: any) => unknown) {
  const file = path.join(dataDir, `${name}.json`);
  const json = JSON.parse(await readFile(file, "utf8"));
  change(json);
  await writeFile(file, `${JSON.stringify(json, null, 2)}\n`);
}
afterEach(() => rm(dir, { recursive: true, force: true }));

type Entry = { key: string; value: string | number; confirmed?: string; note?: string; unit?: string; current?: string };

/** A small workbook holding only the rows a test needs, with the template's own columns. */
async function workbook(entries: Entry[]) {
  const data = await readData(dataDir);
  const byKey = new Map(buildFields(data).fields.map((f) => [f.key, f]));
  const wb = new ExcelJS.Workbook();
  const sheets = new Map<string, ExcelJS.Worksheet>();
  for (const e of entries) {
    const f = byKey.get(e.key);
    const name = f?.sheet ?? "Specs";
    let ws = sheets.get(name);
    if (!ws) {
      ws = wb.addWorksheet(name);
      ws.addRow([COLUMNS.key, COLUMNS.unit, COLUMNS.current, COLUMNS.next, COLUMNS.note, COLUMNS.confirmed]);
      sheets.set(name, ws);
    }
    ws.addRow([e.key, e.unit ?? f?.unit ?? "", e.current ?? f?.current ?? "", e.value, e.note ?? "", e.confirmed ?? "YES"]);
  }
  return { data, wb };
}

const plan = async (entries: Entry[]) => {
  const { data, wb } = await workbook(entries);
  return { data, ...planImport(data, wb, "2026-12-23T00:00:00Z") };
};
const POWER = "spec|mining|powertrain.motor_peak_power";
const PRICE = "product:drive-chain-test|pricePaise";

describe("data sheet export", () => {
  it("marks each value confirmed or TBC, locks all but the three input columns and greys real rows", async () => {
    const data = await readData(dataDir);
    const wb = await buildWorkbook(data);
    expect(wb.worksheets[0]!.name).toBe("README");
    const rows = buildFields(data).fields;
    expect(rows.filter((f) => f.variant === "Mining" && f.sheet === "Specs")).toHaveLength(38);
    expect(rows.find((f) => f.key === "spec|mining|powertrain.motor")!.status).toBe("TBC");
    expect(rows.find((f) => f.key === POWER)!.status).toBe("TBC");
    expect(rows.find((f) => f.key === "spec|mining|powertrain.battery_capacity")!.status).toBe("CONFIRMED");
    // Opening hours drive the slot picker but aren't confirmed until the team says so.
    expect(rows.find((f) => f.key === "testRide|durationMinutes")!.status).toBe("TBC");
    expect(new Set(rows.map((f) => f.status))).toEqual(new Set(["TBC", "CONFIRMED"]));
    expect(rows.find((f) => f.key === "variant|mining|price")!.status).toBe("CONFIRMED");

    const ws = wb.getWorksheet("Specs")!;
    const headers = (ws.getRow(1).values as string[]).slice(1);
    expect(headers).toEqual(["Key", "Variant", "Section", "Label", "Unit", "Current value", "Status", "NEW VALUE", "Source or note", "Confirmed"]);
    const open = ws.getRow(2);
    headers.forEach((h, i) => {
      const locked = open.getCell(i + 1).protection?.locked !== false;
      expect([h, locked]).toEqual([h, !["NEW VALUE", "Source or note", "Confirmed"].includes(h)]);
    });
    expect(open.getCell(10).dataValidation?.formulae).toEqual(['"YES,NO"']);
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });

    let greyed = 0;
    wb.getWorksheet("Variants")!.eachRow((r) => {
      if (r.getCell(1).value !== "variant|mining|price") return;
      greyed++;
      expect(r.getCell(7).protection?.locked).not.toBe(false);
      expect(r.getCell(7).fill).toMatchObject({ fgColor: { argb: "FFD9D9D9" } });
    });
    expect(greyed).toBe(1);
  });

  it("never prints an unconfirmed lender", async () => {
    const wb = await buildWorkbook(await readData(dataDir));
    const all: string[] = [];
    wb.eachSheet((ws) => ws.eachRow((r) => all.push(JSON.stringify(r.values))));
    expect(all.join()).not.toContain("Example Lender");
  });
});

describe("data sheet import", () => {
  it("applies a confirmed row, converting rupees to paise", async () => {
    const p = await plan([{ key: PRICE, value: "₹2,450.50", note: "supplier quote" }]);
    expect(p.invalid).toEqual([]);
    expect(p.changes).toMatchObject([{ from: "", to: "₹2,450.50" }]);
    const product = p.next.products.find((x: { slug: string }) => x.slug === "drive-chain-test");
    expect(product.pricePaise).toBe(245050);
    expect(p.next.confirmed[PRICE]).toEqual({ appliedAt: "2026-12-23T00:00:00Z", note: "supplier quote" });
    expect(buildFields(p.next).fields.find((f) => f.key === PRICE)!.status).toBe("CONFIRMED");
  });

  it("ignores blank and unconfirmed rows", async () => {
    const p = await plan([
      { key: POWER, value: "", confirmed: "YES" },
      { key: PRICE, value: 999, confirmed: "NO" },
      { key: "product:team-tee-test|pricePaise", value: 4, confirmed: "" },
    ]);
    expect(p.changes).toEqual([]);
    expect(p.skipped).toHaveLength(3);
    expect(p.next).toEqual(p.data);
  });

  it("lists bad rows with the reason and leaves their values alone", async () => {
    const p = await plan([
      { key: POWER, value: "13 hp" },
      { key: "spec|mining|powertrain.motor_peak_torque", value: "lots" },
      { key: "spec|mining|performance.top_speed", value: 60, unit: "mph" },
      { key: PRICE, value: -5 },
      { key: "product:team-tee-test|pricePaise", value: -5 },
      { key: "product:team-cap-test|pricePaise", value: "$12" },
      { key: "product:kill-switch-test|pricePaise", value: "1.2 lakh" },
      { key: "testRide|durationMinutes", value: 1 }, // below the zod minimum
      { key: "spec|mining|nope", value: 1 },
      { key: "spec|defence|performance.top_speed", value: 70, current: "1" },
    ]);
    const why = Object.fromEntries(p.invalid.map((r) => [r.key, r.reason]));
    expect(why[POWER]).toMatch(/wrong unit "hp"/);
    expect(why["spec|mining|powertrain.motor_peak_torque"]).toMatch(/not a number/);
    expect(why["spec|mining|performance.top_speed"]).toMatch(/wrong unit "mph"/);
    expect(why["product:team-tee-test|pricePaise"]).toMatch(/negative/);
    expect(why["product:team-cap-test|pricePaise"]).toMatch(/not in rupees/);
    expect(why["product:kill-switch-test|pricePaise"]).toMatch(/not in rupees/);
    expect(why["testRide|durationMinutes"]).toMatch(/5/);
    expect(why["spec|mining|nope"]).toMatch(/unknown Key/);
    expect(p.conflicts).toMatchObject([{ id: "spec|defence|performance.top_speed", atExport: "1", sheetValue: "70" }]);
    expect(p.changes).toEqual([]);
    expect(p.next).toEqual(p.data);
  });

  it("keeps the good rows when another row fails a zod check", async () => {
    const p = await plan([
      { key: "finance:bank-loan|rateMinBps", value: "90%" }, // outside what the site accepts
      { key: POWER, value: "11 kW" },
    ]);
    expect(p.invalid.map((r) => r.key)).toEqual(["finance:bank-loan|rateMinBps"]);
    expect(p.changes.map((r) => r.key)).toEqual([POWER]);
  });

  it("accepts values that are only valid together", async () => {
    const p = await plan([
      { key: "finance:bank-loan|rateMinBps", value: 15 },
      { key: "finance:bank-loan|rateMaxBps", value: 18.5 },
    ]);
    expect(p.invalid).toEqual([]);
    expect(p.next.finance[1]).toMatchObject({ rateMinBps: 1500, rateMaxBps: 1850 });
  });

  it("ignores a confirmed (read-only) row even if someone unlocks and edits it", async () => {
    const p = await plan([{ key: "variant|mining|price", value: 1 }]);
    expect(p.changes).toEqual([]);
    expect(p.skipped[0]!.reason).toMatch(/already confirmed/);
  });

  it("writes nothing when planning; applying backs up first and only touches changed files", async () => {
    const snapshot = async () => Promise.all((await readdir(dataDir)).map((f) => readFile(path.join(dataDir, f), "utf8")));
    const before = await snapshot();
    const p = await plan([{ key: POWER, value: 11 }]);
    expect(await snapshot()).toEqual(before);

    const specsBefore = await readFile(path.join(dataDir, "specs.json"), "utf8");
    const { backup, written } = await writeData(dataDir, path.join(dir, "backups"), p.data, p.next);
    expect(written).toEqual(["specs", "confirmed"]);
    expect(await readFile(path.join(backup, "specs.json"), "utf8")).toBe(specsBefore);
    const specsAfter = await readFile(path.join(dataDir, "specs.json"), "utf8");
    const changed = specsAfter.split("\n").filter((line, i) => line !== specsBefore.split("\n")[i]);
    expect(changed.map((l) => l.trim())).toEqual(['"powertrain.motor_peak_power": 11,']);
  });

  it("round-trips the exported template through a saved file with no changes", async () => {
    const data = await readData(dataDir);
    const file = path.join(dir, "t.xlsx");
    await (await buildWorkbook(data)).xlsx.writeFile(file);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    const p = planImport(data, wb);
    expect([p.changes, p.invalid, p.skipped]).toEqual([[], [], []]);
  });
});

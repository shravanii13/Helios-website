/**
 * npm run data:import -- "data-sheets/GT27 Catalogue-filled.xlsx" [--apply]
 * Without --apply this only prints what would change. Other flags:
 *   --skip-invalid            apply the good rows even if some fail
 *   --use-sheet=<ids|all>     conflicts where the sheet wins
 *   --keep-admin=<ids|all>    conflicts where the value on the site wins
 *   --confirm-removals        go ahead although a removed item has open orders or enquiries
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { planCatalogue, type CataloguePlan } from "../src/lib/datasheet/catalogue-import";
import { SNAPSHOT } from "../src/lib/datasheet/catalogue-sheets";
import { planImport, validate, writeData, type Choose, type Plan, type Problem } from "../src/lib/datasheet/import";
import { applyToFiles, openReferences, syncDb } from "../src/lib/datasheet/sync";
import { openSite } from "./sheet-db";

const args = process.argv.slice(2);
// PowerShell can swallow the "--", in which case npm turns the flags into npm_config_* variables.
const env = (name: string) => process.env[`npm_config_${name.replaceAll("-", "_")}`];
const flag = (name: string) => args.includes(`--${name}`) || env(name) === "true";
const list = (name: string) => (args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=") ?? env(name) ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error('Usage: npm run data:import -- "data-sheets/GT27 Catalogue-filled.xlsx" [--apply] [--skip-invalid]');
  process.exit(1);
}
if (!existsSync(file)) {
  console.error(`✖ No such file: ${file}`);
  process.exit(1);
}
const [useSheet, keepAdmin] = [list("use-sheet"), list("keep-admin")];
const choose: Choose = (id) => (useSheet.includes(id) ? "sheet" : keepAdmin.includes(id) ? "admin" : useSheet.includes("all") ? "sheet" : keepAdmin.includes("all") ? "admin" : undefined);

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);
const { db, files, state, site } = await openSite();
const PHOTOS = "data-sheets/part-photos";
const done = async (code: number) => {
  await db.$disconnect();
  process.exit(code);
};

// The two workbooks are told apart by the catalogue's hidden snapshot sheet.
const catalogue = Boolean(wb.getWorksheet(SNAPSHOT));
const plan: Plan & Partial<CataloguePlan> = catalogue
  ? planCatalogue(site, wb, existsSync(PHOTOS) ? readdirSync(PHOTOS) : [], {
      choose,
      reserved: { slugs: [...state.products, ...state.addons].map((x) => x.slug), skus: state.products.flatMap((p) => [p.sku, p.partNumber]) },
    })
  : planImport(site, wb, undefined, choose);

const short = (s: string) => {
  const one = s.replace(/\n/g, " / ");
  return one.length > 50 ? `${one.slice(0, 49)}…` : one || "(blank)";
};
const problems = (title: string, rows: Problem[]) => {
  if (!rows.length) return;
  console.log(`\n${title} (${rows.length})`);
  for (const r of rows) console.log(`  ${r.sheet} row ${r.row}: ${r.what} — ${r.reason}`);
};

console.log(`\nChanges (${plan.changes.length})`);
if (plan.changes.length) console.table(plan.changes.map((c) => ({ Sheet: c.sheet, Row: c.row, What: short(c.what), Old: short(c.from), New: short(c.to) })));
problems("Skipped", plan.skipped);
problems("Warnings", plan.warnings ?? []);
problems("Invalid", plan.invalid);
if (plan.missingImages?.length) {
  console.log(`\nImage files not in ${PHOTOS}/ (${plan.missingImages.length})`);
  for (const m of plan.missingImages) console.log(`  ${m.sheet} row ${m.row}: ${m.file}`);
}
if (plan.conflicts.length) {
  console.log(`\nConflicts: changed both on the site and in the sheet since the export (${plan.conflicts.length})`);
  console.table(plan.conflicts.map((c) => ({ Id: c.id, Sheet: c.sheet, Row: c.row, "At export": short(c.atExport), "On the site now": short(c.now), "In the sheet": short(c.sheetValue) })));
  console.log("Choose a winner for each with --use-sheet=<Id,Id|all> or --keep-admin=<Id,Id|all>.");
}
const references = plan.removals?.length ? await openReferences(db, plan.removals) : [];
if (references.length) {
  console.log("\n⚠ You are removing items that are still in use:");
  for (const r of references) console.log(`  ${r}`);
  console.log("Past and open orders keep their items and prices. Add --confirm-removals to go ahead.");
}
if (plan.changes.some((c) => c.sheet === "Variants" && /price/i.test(c.what))) {
  console.log("\nVariant prices apply to new quotes and configurator totals only. Existing orders, quotes and enquiries keep their prices.");
}
console.log(`\n${plan.untouched} other rows are left as they are.`);

if (!flag("apply")) {
  console.log("\nDry run: nothing was written. Add --apply to save.");
  await done(plan.invalid.length || plan.conflicts.length ? 1 : 0);
}
const stop = async (why: string) => {
  console.error(`\n✖ Nothing was written: ${why}`);
  await done(1);
};
if (plan.invalid.length && !flag("skip-invalid")) await stop("fix the invalid rows, or add --skip-invalid to apply the others.");
if (plan.conflicts.length) await stop("choose who wins each conflict (--use-sheet=… or --keep-admin=…).");
if (references.length && !flag("confirm-removals")) await stop("items being removed are still in use. Add --confirm-removals to go ahead.");
if (!plan.changes.length) {
  console.log("\nNothing to apply.");
  await done(0);
}

// The same change for the data files, checked before anything is written.
const filesNext = applyToFiles(files, site, plan.next);
const bad = validate(filesNext);
if (bad.length) await stop(`data/*.json would become invalid:\n  ${bad.join("\n  ")}`);
// Convert the photos first: a broken file should stop the import.
const photos = await Promise.all(
  (plan.images ?? []).map(async (p) => ({
    ...p,
    bytes: await sharp(path.join(PHOTOS, p.file)).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
  })),
);
await db.$transaction((tx) => syncDb(tx, site, plan.next), { timeout: 60_000, maxWait: 10_000 });
if (photos.length) mkdirSync("public/parts", { recursive: true });
for (const p of photos) writeFileSync(path.join("public", p.out), p.bytes);
const { backup, written } = await writeData("data", "data-sheets/backups", files, filesNext);
console.log(`\n✔ Updated the database, and ${written.map((f) => `data/${f}.json`).join(", ")}\n  Previous data files saved in ${backup}`);

// A running site caches catalogue pages for up to an hour: ask it to refresh now.
const url = process.env.SITE_URL || "http://localhost:3000";
const refreshed = process.env.CRON_SECRET
  ? await fetch(`${url}/api/cron/revalidate`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)
  : false;
console.log(refreshed ? `✔ ${url} refreshed its catalogue pages.` : `The site at ${url} wasn't refreshed (not running, or no CRON_SECRET): restart it, or wait up to an hour.`);
// No process.exit here: it crashes Node on Windows while the fetch socket is still closing.
await db.$disconnect();

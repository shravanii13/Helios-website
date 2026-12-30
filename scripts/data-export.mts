/** npm run data:export: write data-sheets/thr-data.xlsx from what the site shows now. */
import { mkdir } from "node:fs/promises";
import { buildWorkbook } from "../src/lib/datasheet/workbook";
import { openSite } from "./sheet-db";

const out = "data-sheets/thr-data.xlsx";
const { db, site } = await openSite();
await db.$disconnect();
const wb = await buildWorkbook(site);
await mkdir("data-sheets", { recursive: true });
await wb.xlsx.writeFile(out);
console.log(`✔ Wrote ${out}`);
for (const ws of wb.worksheets.slice(1)) console.log(`  ${ws.name}: ${ws.rowCount - 1} rows`);

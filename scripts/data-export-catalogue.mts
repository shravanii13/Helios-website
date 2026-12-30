/** npm run data:export-catalogue: write "data-sheets/GT27 Catalogue.xlsx" from what the site shows now. */
import { mkdir, writeFile } from "node:fs/promises";
import { buildCatalogueWorkbook } from "../src/lib/datasheet/catalogue-sheets";
import { openSite } from "./sheet-db";

const out = "data-sheets/GT27 Catalogue.xlsx";
const { db, site } = await openSite();
await db.$disconnect();
const wb = await buildCatalogueWorkbook(site);
await mkdir("data-sheets/part-photos", { recursive: true });
await writeFile(
  "data-sheets/part-photos/README.md",
  'Put part photos (jpg, png or webp) here and type the file name in the Components sheet, "Image file name" column.\n',
);
await wb.xlsx.writeFile(out);
console.log(`✔ Wrote ${out}`);

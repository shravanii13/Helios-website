/** Reads data/*.json from disk and validates it. Node-only (seed, scripts, tests). */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { catalogueFiles, validateCatalogue, CatalogueError, type CatalogueFileName } from "./schema";

export async function loadCatalogue(dataDir = path.resolve(process.cwd(), "data")) {
  const raw = {} as Record<CatalogueFileName, unknown>;
  const issues: string[] = [];
  for (const file of Object.keys(catalogueFiles) as CatalogueFileName[]) {
    try {
      raw[file] = JSON.parse(await readFile(path.join(dataDir, file), "utf8"));
    } catch (e) {
      issues.push(`${file}: ${e instanceof SyntaxError ? `not valid JSON (${e.message})` : (e as Error).message}`);
    }
  }
  if (issues.length) throw new CatalogueError(issues);
  return validateCatalogue(raw);
}

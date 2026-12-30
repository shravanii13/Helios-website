/**
 * Runs in the Vercel build. Loads data/*.json into a brand-new database once;
 * later deploys leave the catalogue alone, so admin-panel edits survive.
 * To reload the files on purpose, run `npm run seed` against that database.
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });

import { createPrisma } from "../src/lib/prisma";

async function main() {
  const db = createPrisma();
  const variants = await db.variant.count().finally(() => db.$disconnect());
  if (variants > 0) return console.log(`Database already has ${variants} variants: seed skipped.`);
  console.log("New database: loading data/ …");
  await import("../prisma/seed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

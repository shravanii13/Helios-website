import { execSync } from "node:child_process";
import "./db"; // loads .env.local

const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * Seeds a catalogue into the local database and tells the running server to
 * reload it. With no folder it seeds data/, the real catalogue. This overwrites
 * catalogue edits made in the local admin panel.
 */
export async function seedCatalogue(dataDir = "") {
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit", env: { ...process.env, SEED_DATA_DIR: dataDir } });
  const res = await fetch(`http://localhost:${PORT}/api/cron/revalidate`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  if (!res.ok) throw new Error(`Couldn't refresh the catalogue (${res.status}): set CRON_SECRET in .env.local.`);
}

/** The site ships with no parts, add-ons or specs, so the tests bring their own. */
export default async function setup() {
  await seedCatalogue("tests/fixtures/datasheet/data");
}

/** The data files plus what the database says now, shared by the sheet export and import. */
import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });

import { loadDbState, overlayDb } from "../src/lib/datasheet/db-state";
import { readData } from "../src/lib/datasheet/workbook";
import { createPrisma } from "../src/lib/prisma";

export async function openSite() {
  const db = createPrisma();
  const files = await readData("data");
  try {
    const state = await loadDbState(db);
    return { db, files, state, site: overlayDb(files, state) };
  } catch (e) {
    await db.$disconnect();
    console.error(`✖ Can't read the database, which holds the current stock and admin edits. Start it (npm run db:up) and try again.\n  ${(e as Error).message.split("\n").pop()}`);
    process.exit(1);
  }
}

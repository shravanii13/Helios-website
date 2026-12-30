import { sql } from "./db";
import { seedCatalogue } from "./global-setup";

/** Remove the people the tests created (all @e2e.test), so `npm run admin:create` still works afterwards. */
export default async function teardown() {
  // Put the real catalogue back.
  await seedCatalogue();
  const who = `select id from "user" where email like '%@e2e.test'`;
  await sql(`delete from "AuditLog" where "actorId" in (${who})`);
  await sql(`delete from "Cart" where "userId" in (${who})`);
  await sql(`delete from "user" where email like '%@e2e.test'`);
}

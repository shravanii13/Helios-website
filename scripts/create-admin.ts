/**
 * npm run admin:create
 *
 * One-off: makes FIRST_ADMIN_EMAIL the first ADMIN and sends them a sign-in link.
 * There is no password. Refuses if a different ADMIN already exists. Running it
 * again for the same address just sends a fresh link.
 */
import "./load-env"; // must stay first
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { auth, MAGIC_LINK_MINUTES } from "../src/lib/auth/server";
import { db } from "../src/lib/db";

async function main() {
  const parsed = z.email().safeParse((process.env.FIRST_ADMIN_EMAIL ?? "").trim().toLowerCase());
  if (!parsed.success) throw new Error("Set FIRST_ADMIN_EMAIL to a valid address in .env.local, then run npm run admin:create again.");
  const email = parsed.data;

  const admins = await db.user.findMany({ where: { role: "ADMIN" }, select: { id: true, email: true } });
  if (admins.length && !admins.some((a) => a.email.toLowerCase() === email)) {
    throw new Error("An ADMIN already exists. This command only creates the first one. Ask that admin to add you as staff.");
  }
  const existing = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  const user = existing
    ? await db.user.update({ where: { id: existing.id }, data: { role: "ADMIN" } })
    : await db.user.create({ data: { id: randomUUID(), email, name: "", role: "ADMIN", emailVerified: false } });
  if (existing?.role !== "ADMIN") {
    await db.auditLog.create({ data: { actorId: user.id, action: "admin.bootstrap", entity: "User", entityId: user.id } });
  }

  const since = new Date();
  const base = process.env.BETTER_AUTH_URL || process.env.SITE_URL || "http://localhost:3000";
  await auth().api.signInMagicLink({ body: { email, callbackURL: "/admin" }, headers: new Headers({ origin: new URL(base).origin }) });

  const mail = await db.emailLog.findFirst({ where: { template: "auth.sign-in", originalTo: email, createdAt: { gte: since } }, orderBy: { createdAt: "desc" } });
  if (!mail) throw new Error("The sign-in email wasn't recorded. Check the database.");
  const demo = (process.env.DEMO_MODE ?? "true") !== "false";
  if (mail.status === "SENT" && !demo) {
    console.log(`✔ ADMIN ready. A sign-in link was emailed to ${email}; it expires in ${MAGIC_LINK_MINUTES} minutes.`);
  } else {
    // Demo mode (mail goes to the sandbox) or no email provider: the person at this terminal already has database access.
    const link = /href="([^"]*\/api\/auth\/magic-link\/verify[^"]*)"/.exec(mail.html)?.[1]?.replace(/&amp;/g, "&");
    console.log(`✔ ADMIN ready. The email was not delivered to ${email} (${demo ? "demo mode" : mail.status.toLowerCase()}).`);
    console.log(`  Open this link within ${MAGIC_LINK_MINUTES} minutes to sign in:\n\n  ${link ?? "(link not found)"}\n`);
  }
}

main()
  .catch((e) => {
    console.error(`✖ ${(e as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

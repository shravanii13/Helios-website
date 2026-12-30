import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { sql, uniq } from "./db";

/** Records and sign-in for the admin and account tests. All people use @e2e.test so teardown can find them. */

export type Role = "CUSTOMER" | "STAFF" | "ADMIN";
export const newEmail = (what: string) => `${what}-${uniq().toLowerCase()}@e2e.test`;

export async function makeUser(role: Role, email = newEmail(role.toLowerCase())) {
  const id = randomUUID();
  await sql(`insert into "user" (id, name, email, role, "updatedAt") values ($1, $2, $3, $4, now())`, [id, `E2E ${role}`, email, role]);
  return { id, email };
}

/** The real flow: ask for a link on the sign-in page, then open the link from the outbox. */
export async function signInAs(page: Page, email: string, next = "/admin") {
  await page.goto(`/account/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Check your email" })).toBeVisible();
  const [mail] = await sql<{ html: string }>(`select html from "EmailLog" where template = 'auth.sign-in' and "originalTo" = $1 order by "createdAt" desc limit 1`, [email]);
  const link = /href="([^"]*magic-link\/verify[^"]*)"/.exec(mail.html)![1].replace(/&amp;/g, "&");
  await page.goto(link);
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

export async function signInNew(page: Page, role: Role, next = "/admin") {
  const u = await makeUser(role);
  await signInAs(page, u.email, next);
  return u;
}

export async function makeBooking(o: { kind?: "TEST_RIDE" | "SERVICE"; status?: string; email?: string; daysAhead?: number } = {}) {
  const kind = o.kind ?? "SERVICE";
  const [res] = await sql<{ id: string; locationId: string }>(`select id, "locationId" from "Resource" where kind = $1 limit 1`, [kind === "TEST_RIDE" ? "TEST_RIDE" : "SERVICE_BAY"]);
  const id = randomUUID();
  const ref = `${kind === "TEST_RIDE" ? "TR" : "SV"}-E2E${uniq()}`;
  const email = o.email ?? newEmail("rider");
  await sql(
    `insert into "Booking" (id, ref, kind, status, "locationId", "resourceId", seat, "startsAt", "endsAt", name, phone, email, "consentAt", "consentVersion", "updatedAt")
     values ($1, $2, $3, $4, $5, $6, 0, (now() at time zone 'UTC') + ($7 || ' days')::interval, (now() at time zone 'UTC') + ($7 || ' days')::interval + interval '1 hour', 'E2E Rider', '+919876543210', $8, now(), 'e2e', now())`,
    [id, ref, kind, o.status ?? "BOOKED", res.locationId, res.id, String(o.daysAhead ?? 200), email],
  );
  return { id, ref, email };
}

export async function makeClaim() {
  const [variant] = await sql<{ id: string }>(`select id from "Variant" where active order by sort limit 1`);
  const vehicleId = randomUUID();
  const email = newEmail("owner");
  await sql(`insert into "OwnedVehicle" (id, vin, "variantId", "purchaseDate", "ownerName", phone, email, "consentAt") values ($1, $2, $3, current_date - 30, 'E2E Owner', '+919876543210', $4, now())`, [vehicleId, `E2EVIN${uniq()}`, variant.id, email]);
  const id = randomUUID();
  const ref = `WC-E2E${uniq()}`;
  await sql(`insert into "WarrantyClaim" (id, ref, "vehicleId", component, description, "consentAt", "updatedAt") values ($1, $2, $3, 'MOTOR', 'E2E: motor makes a noise', now(), now())`, [id, ref, vehicleId]);
  return { id, ref, email };
}

export async function makeOrder(o: { status?: string; fulfilment?: "PICKUP" | "DELIVERY"; paid?: boolean; email?: string } = {}) {
  const id = randomUUID();
  const number = `THR-E2E-${uniq()}`;
  const email = o.email ?? newEmail("buyer");
  const paid = o.paid ?? true;
  await sql(
    `insert into "Order" (id, number, kind, status, fulfilment, name, email, phone, "subtotalPaise", "totalPaise", "consentAt", "paidAt", "stockReleasedAt", "updatedAt")
     values ($1, $2, 'SHOP', $3, $4, 'E2E Buyer', $5, '+919876543210', 100000, 100000, now(), $6, now(), now())`,
    [id, number, o.status ?? "PLACED", o.fulfilment ?? "DELIVERY", email, paid ? new Date().toISOString() : null],
  );
  if (paid) {
    await sql(`insert into "Payment" (id, "orderId", "razorpayOrderId", "razorpayPaymentId", "amountPaise", status, "updatedAt") values ($1, $2, $3, $4, 100000, 'CAPTURED', now())`, [randomUUID(), id, `order_E2E${uniq()}`, `pay_E2E${uniq()}`]);
  }
  return { id, number, email };
}

export async function makeQuote() {
  const id = randomUUID();
  const ref = `RFQ-E2E${uniq()}`;
  const email = newEmail("rfq");
  await sql(`insert into "QuoteRequest" (id, ref, name, email, phone, items, "consentAt", "updatedAt") values ($1, $2, 'E2E Quoter', $3, '+919876543210', $4, now(), now())`, [id, ref, email, JSON.stringify([{ description: "Custom bracket", partNumber: "", qty: 2 }])]);
  return { id, ref, email };
}

export const emailsFor = async (relatedId: string) => (await sql<{ template: string }>(`select template from "EmailLog" where "relatedId" = $1 order by "createdAt"`, [relatedId])).map((r) => r.template);
export const auditFor = async (entityId: string) => (await sql<{ action: string }>(`select action from "AuditLog" where "entityId" = $1 order by "createdAt"`, [entityId])).map((r) => r.action);

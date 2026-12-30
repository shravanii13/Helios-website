import { expect, test, type Page } from "@playwright/test";
import { auditFor, emailsFor, makeBooking, makeClaim, makeOrder, makeQuote, makeUser, newEmail, signInAs, signInNew } from "./admin-fixtures";
import { randomIp, sql, uniq } from "./db";

/** One flow per staff action. Desktop only: some touch shared catalogue rows. */
test.skip(({ isMobile }) => isMobile, "staff flows run on the desktop project only");

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

const done = (page: Page, text: string | RegExp) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
const form = (page: Page, name: string) => page.getByRole("form", { name, exact: true });
const one = async <T>(q: string, params: unknown[]) => (await sql<T>(q, params))[0];

test("service job: every step emails the customer and is audited", async ({ page }) => {
  await signInNew(page, "STAFF");
  const b = await makeBooking();
  await page.goto(`/admin/jobs/${b.id}`);
  for (const step of ["checked in", "in service", "ready", "completed"]) {
    await page.getByRole("button", { name: `Mark ${step}` }).click();
    await done(page, `${b.ref}: ${step}`);
  }
  await expect(page.getByRole("button", { name: /^Mark/ })).toHaveCount(0);
  expect(await one(`select status from "Booking" where id = $1`, [b.id])).toEqual({ status: "COMPLETED" });
  expect(await emailsFor(b.id)).toEqual(["booking.status", "booking.status", "booking.status", "booking.status"]);
  expect(await auditFor(b.id)).toEqual(["booking.status", "booking.status", "booking.status", "booking.status"]);
});

test("mark a missed appointment", async ({ page }) => {
  await signInNew(page, "STAFF");
  const b = await makeBooking({ daysAhead: -1 });
  await page.goto(`/admin/jobs/${b.id}`);
  await page.getByRole("button", { name: "Mark as missed" }).click();
  await done(page, "marked as missed");
  expect(await auditFor(b.id)).toEqual(["booking.no-show"]);
});

test("cancel a booking with a reason", async ({ page }) => {
  await signInNew(page, "STAFF");
  const b = await makeBooking();
  await page.goto(`/admin/jobs/${b.id}`);
  const f = form(page, "Cancel booking");
  await f.getByLabel("Reason").fill("Workshop closed that day");
  await f.getByRole("checkbox").check();
  await f.getByRole("button", { name: "Cancel booking" }).click();
  await done(page, `${b.ref} cancelled`);
  expect(await one(`select status from "Booking" where id = $1`, [b.id])).toEqual({ status: "CANCELLED" });
  expect(await emailsFor(b.id)).toContain("booking.cancelled");
});

test("warranty claim: review, then reject with a reason the customer sees", async ({ page }) => {
  await signInNew(page, "STAFF");
  const c = await makeClaim();
  await page.goto(`/admin/claims/${c.id}`);
  await page.getByRole("button", { name: "Start review" }).click();
  await done(page, "under review");
  await page.getByLabel("Reason (the customer sees this)").fill("Damage from water immersion");
  await page.getByRole("button", { name: "Reject claim" }).click();
  await done(page, `${c.ref}: rejected`);
  expect(await one(`select status, "rejectReason" from "WarrantyClaim" where id = $1`, [c.id])).toEqual({ status: "REJECTED", rejectReason: "Damage from water immersion" });
  expect(await emailsFor(c.id)).toEqual(["claim.under_review", "claim.rejected"]);
});

test("warranty claim: approve sends the slot link, then resolve", async ({ page }) => {
  await signInNew(page, "STAFF");
  const c = await makeClaim();
  await page.goto(`/admin/claims/${c.id}`);
  await page.getByRole("button", { name: "Approve claim" }).click();
  await done(page, "approved");
  const mail = await one<{ html: string }>(`select html from "EmailLog" where "relatedId" = $1 and template = 'claim.approved'`, [c.id]);
  expect(mail.html).toContain("Choose a service slot");
  await page.getByRole("button", { name: "Mark resolved" }).click();
  await done(page, "resolved");
  expect(await auditFor(c.id)).toEqual(["claim.approved", "claim.resolved"]);
});

test("order: confirm and ship with tracking", async ({ page }) => {
  await signInNew(page, "STAFF");
  const o = await makeOrder();
  await page.goto(`/admin/orders/${o.id}`);
  const f = form(page, "Update status");
  await f.getByLabel("New status").selectOption("CONFIRMED");
  await f.getByRole("button", { name: "Update and email customer" }).click();
  await done(page, `${o.number}: confirmed`);
  await f.getByLabel("New status").selectOption("SHIPPED");
  await f.getByLabel("Courier").fill("Test Courier");
  await f.getByLabel("Tracking link").fill("https://example.com/track/123");
  await f.getByRole("button", { name: "Update and email customer" }).click();
  await done(page, `${o.number}: shipped`);
  expect(await one(`select status, courier, "trackingUrl" from "Order" where id = $1`, [o.id])).toEqual({ status: "SHIPPED", courier: "Test Courier", trackingUrl: "https://example.com/track/123" });
  expect(await emailsFor(o.id)).toEqual(["order.confirmed", "order.shipped"]);
});

test("order: cancelling a paid order refunds it", async ({ page }) => {
  await signInNew(page, "STAFF");
  const o = await makeOrder();
  await page.goto(`/admin/orders/${o.id}`);
  const f = form(page, "Cancel order");
  await f.getByLabel("Reason (the customer sees this)").fill("Part unavailable");
  await f.getByRole("checkbox").check();
  await f.getByRole("button", { name: "Cancel order" }).click();
  await done(page, `${o.number} cancelled`);
  expect(await sql(`select status, "amountPaise" from "Refund" where "orderId" = $1`, [o.id])).toEqual([{ status: "PROCESSED", amountPaise: 100000 }]);
  expect(await emailsFor(o.id)).toContain("order.cancelled");
});

test("order: partial refunds, never more than was paid", async ({ page }) => {
  await signInNew(page, "STAFF");
  const o = await makeOrder({ status: "DELIVERED" });
  await page.goto(`/admin/orders/${o.id}`);
  const refund = async (amount: string) => {
    const f = form(page, "Refund");
    await f.getByLabel("Amount (₹)").fill(amount);
    await f.getByLabel("Refund reason (the customer sees this)").fill("Damaged in transit");
    await f.getByRole("checkbox").check();
    await f.getByRole("button", { name: "Send refund" }).click();
  };
  await refund("250.50");
  await done(page, "Refund of ₹250.50");
  await expect(page.getByText("Up to ₹749.50 can still be refunded.")).toBeVisible();
  await refund("800");
  await expect(page.getByRole("alert").filter({ hasText: "more than what's left" })).toBeVisible();
  await refund("749.50");
  await done(page, "Refund of ₹749.50");
  expect(await one(`select status from "Payment" where "orderId" = $1`, [o.id])).toEqual({ status: "REFUNDED" });
  expect(await one(`select sum("amountPaise")::int as total from "Refund" where "orderId" = $1`, [o.id])).toEqual({ total: 100000 });
  expect(await emailsFor(o.id)).toEqual(["order.refunded", "order.refunded"]);
});

test("reply to a quote request", async ({ page }) => {
  await signInNew(page, "STAFF");
  const q = await makeQuote();
  await page.goto(`/admin/quotes/${q.id}`);
  await page.getByLabel("Unit price (₹)").fill("450");
  await page.getByLabel("Lead time (days, optional)").fill("10");
  await page.getByRole("button", { name: "Send quote" }).click();
  await done(page, "Quote of ₹900 emailed");
  expect(await one(`select status, "quotedTotalPaise" from "QuoteRequest" where id = $1`, [q.id])).toEqual({ status: "QUOTED", quotedTotalPaise: 90000 });
  expect(await emailsFor(q.id)).toContain("quote.ready");
});

test("leads: update a status, export CSV that a spreadsheet can't execute", async ({ page }) => {
  await signInNew(page, "STAFF");
  const name = `=HYPERLINK("x") ${uniq()}`;
  const id = `e2e-lead-${uniq()}`;
  await sql(`insert into "Lead" (id, type, name, phone, email, "consentAt") values ($1, 'SALES', $2, '+919876543210', $3, now())`, [id, name, newEmail("lead")]);
  await page.goto("/admin/leads");
  await page.getByRole("form", { name: `Mark ${name} contacted` }).getByRole("button").click();
  await done(page, "Lead updated");
  expect(await one(`select status from "Lead" where id = $1`, [id])).toEqual({ status: "CONTACTED" });

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download CSV" }).click();
  const file = await (await download).createReadStream();
  let csv = "";
  for await (const chunk of file) csv += chunk;
  expect(csv).toContain(`"'=HYPERLINK(""x"")`);
  expect(csv).toContain('"Received (IST)","Type","Status"');
  await sql(`delete from "Lead" where id = $1`, [id]);
});

test("chat: close a handoff and clear an unanswered question", async ({ page }) => {
  await signInNew(page, "STAFF");
  const tag = uniq();
  await sql(`insert into "HandoffTicket" (id, name, summary) values ($1, 'E2E Visitor', $2)`, [`e2e-h-${tag}`, `Needs help ${tag}`]);
  await sql(`insert into "UnansweredQuestion" (id, question) values ($1, $2)`, [`e2e-q-${tag}`, `Is there a roof rack ${tag}?`]);
  await page.goto("/admin/chat");
  await page.getByRole("row").filter({ hasText: `Needs help ${tag}` }).getByRole("button", { name: "Close" }).click();
  await done(page, "Handoff closed");
  await page.getByRole("row").filter({ hasText: `roof rack ${tag}` }).getByRole("button", { name: "Dealt with" }).click();
  await done(page, "Marked as dealt with");
  expect(await auditFor(`e2e-h-${tag}`)).toEqual(["handoff.close"]);
  expect(await auditFor(`e2e-q-${tag}`)).toEqual(["question.resolve"]);
});

test("calendar: change location settings, add and remove closed dates", async ({ page }) => {
  await signInNew(page, "STAFF");
  await page.goto("/admin/calendar");
  const settings = form(page, "Location settings");
  const map = settings.getByLabel("Map link");
  const before = await map.inputValue();
  const id = await settings.locator('input[name="id"]').inputValue();
  await map.fill("https://example.com/map");
  await settings.getByRole("button", { name: "Save location" }).click();
  await done(page, "saved");
  expect(await one(`select "mapUrl" from "Location" where id = $1`, [id])).toEqual({ mapUrl: "https://example.com/map" });
  await map.fill(before);
  await settings.getByRole("button", { name: "Save location" }).click();
  await expect.poll(async () => (await one<{ mapUrl: string | null }>(`select "mapUrl" from "Location" where id = $1`, [id])).mapUrl ?? "").toBe(before);
  // The page is still applying that save; wait for it before typing again.
  await expect(settings.getByRole("button", { name: "Save location" })).toBeEnabled();

  // Bad hours are refused with a message, and what was typed stays.
  await settings.getByLabel(/^Monday hours/).fill("18:00-09:00");
  await settings.getByRole("button", { name: "Save location" }).click();
  await expect(settings.getByRole("alert")).toContainText("open time must be before close time");
  await expect(settings.getByLabel(/^Monday hours/)).toHaveValue("18:00-09:00");

  // Far beyond the booking window, so booking tests aren't affected.
  const day = new Date(Date.now() + 500 * 86_400_000).toISOString().slice(0, 10);
  const reason = `E2E closed ${uniq()}`;
  const add = form(page, "Add closed dates");
  await add.getByLabel("From").fill(day);
  await add.getByLabel("Reason").fill(reason);
  await add.getByRole("button", { name: "Add closed dates" }).click();
  await done(page, "Closed dates added");
  await page.getByRole("form", { name: `Remove closed date ${reason}` }).getByRole("button").click();
  await done(page, "Closed dates removed");
  expect(await sql(`select 1 from "Blackout" where reason = $1`, [reason])).toHaveLength(0);
});

test("catalogue: every section's form saves what it shows", async ({ page }) => {
  await signInNew(page, "STAFF");
  for (const section of ["variants", "specs", "addons", "products", "service-types", "warranty", "finance", "faq"]) {
    await page.goto(`/admin/catalogue/${section}`);
    await page.getByRole("table").getByRole("link").first().click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").filter({ hasText: "saved." }), section).toBeVisible();
  }
});

test("catalogue: seed rules hold, then add, hide and remove an FAQ", async ({ page }) => {
  await signInNew(page, "STAFF");

  const slug = `e2e-faq-${uniq().toLowerCase()}`;
  await page.goto("/admin/catalogue/faq/new");
  await page.getByLabel(/^Slug/).fill(slug);
  await page.getByLabel("Question", { exact: true }).fill("Is this an end-to-end test question?");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "answer" })).toBeVisible();
  await expect(page.getByLabel("Question", { exact: true })).toHaveValue("Is this an end-to-end test question?");
  await page.getByLabel("Answer", { exact: true }).fill("Yes. It is removed afterwards.");
  await page.getByLabel("Category").fill("Testing");
  await page.getByRole("button", { name: "Save" }).click();
  await done(page, "saved.");

  await page.goto("/admin/catalogue/faq");
  await page.getByRole("form", { name: "Hide Is this an end-to-end test question?" }).first().getByRole("button").click();
  await done(page, "Hidden from the site");
  const row = await one<{ id: string; active: boolean }>(`select id, active from "Faq" where slug = $1`, [slug]);
  expect(row.active).toBe(false);
  expect(await auditFor(row.id)).toEqual(["catalogue.create", "catalogue.deactivate"]);
  await sql(`delete from "Faq" where id = $1`, [row.id]);
});

test("admin adds a staff member, then removes them and they are signed out", async ({ page, browser }) => {
  await signInNew(page, "ADMIN");
  const email = newEmail("newstaff");
  await page.goto("/admin/staff");
  await page.getByLabel("Name").fill("E2E Newcomer");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Add and email a sign-in link" }).click();
  await done(page, `${email} is now staff`);

  const theirs = await browser.newContext();
  const their = await theirs.newPage();
  await their.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
  await signInAs(their, email);
  await expect(their.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();

  await page.goto("/admin/staff");
  await page.getByRole("form", { name: `Remove ${email}` }).getByRole("button").click();
  await done(page, "Access removed");
  const res = await their.request.get("/admin", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(await one(`select role from "user" where email = $1`, [email])).toEqual({ role: "CUSTOMER" });
  await theirs.close();
});

test("outbox hides sign-in links, and a replayed staff action is refused for a customer", async ({ page, browser }) => {
  const victim = await makeUser("ADMIN");
  await signInNew(page, "STAFF");
  const other = await browser.newContext();
  const o = await other.newPage();
  await o.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
  await signInAs(o, victim.email);
  const mail = await one<{ id: string }>(`select id from "EmailLog" where "originalTo" = $1`, [victim.email]);
  await page.goto(`/admin/outbox/${mail.id}`);
  await expect(page.getByText("Sign-in emails aren't shown")).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);

  // Capture a real staff server action, then send the same request with a customer's cookies.
  const tag = uniq();
  await sql(`insert into "UnansweredQuestion" (id, question) values ($1, $2)`, [`e2e-r-${tag}`, `Replay ${tag}?`]);
  await page.goto("/admin/chat");
  let captured: { headers: Record<string, string>; body: Buffer } | undefined;
  await page.route("**/admin/chat", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    captured = { headers: await route.request().allHeaders(), body: route.request().postDataBuffer()! };
    await route.abort();
  });
  await page.getByRole("row").filter({ hasText: `Replay ${tag}` }).getByRole("button", { name: "Dealt with" }).click();
  await expect.poll(() => captured).toBeTruthy();

  await signInNew(o, "CUSTOMER", "/account");
  const headers = Object.fromEntries(Object.entries(captured!.headers).filter(([k]) => !k.startsWith(":") && !["cookie", "content-length", "host"].includes(k)));
  for (const url of ["/admin/chat", "/", "/account"]) await o.request.post(url, { headers, data: captured!.body, maxRedirects: 0 });
  expect(await one(`select resolved from "UnansweredQuestion" where id = $1`, [`e2e-r-${tag}`])).toEqual({ resolved: false });
  await sql(`delete from "UnansweredQuestion" where id = $1`, [`e2e-r-${tag}`]);
  await other.close();
});

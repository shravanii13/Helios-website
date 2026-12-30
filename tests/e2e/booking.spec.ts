import { expect, test, type Page } from "@playwright/test";
import { PDF_MIN, PNG_1PX, randomIp, sql, uniq } from "./db";

/**
 * Phase 3 flows end to end, against a production build and the local database.
 * Every test cancels what it booked, so runs don't fill the calendar.
 */

// These flows share real slots in one database, so they run one at a time on one
// browser project. Mobile layouts of the same pages are covered by the screenshots.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "booking flows run on the desktop project only");

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

/** Pick a date (first or last bookable) and the first time with a free seat; returns the held slot's label. */
async function pickSlot(page: Page, which: "first" | "last" = "first") {
  const days = page.getByRole("group", { name: "Date" }).filter({ visible: true }).getByRole("button");
  await expect(days.first()).toBeVisible();
  await (which === "first" ? days.first() : days.last()).click();
  const time = page.getByRole("button", { name: /left$/ }).filter({ visible: true }).first();
  await time.click();
  await expect(page.getByText(/We.re holding this slot for you/).filter({ visible: true })).toBeVisible();
}

async function cancelFromManagePage(page: Page) {
  await page.getByRole("button", { name: "Cancel booking" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yes, cancel" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Booking cancelled" })).toBeVisible();
}

test("book a test ride: confirmation page, email with .ics, manage link, cancel", async ({ page }) => {
  const email = `e2e-ride-${uniq().toLowerCase()}@example.com`;
  await page.goto("/test-ride?variant=mining");
  await expect(page.getByRole("heading", { name: "What to expect" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Mining/ })).toBeChecked();
  await page.getByRole("button", { name: /Next: Location/ }).click();
  await page.getByRole("button", { name: /Next: Date & time/ }).click();
  await pickSlot(page);
  await page.getByRole("button", { name: /Next: Your details/ }).click();

  // Validation happens before moving on.
  await page.getByRole("button", { name: /Next: Confirm/ }).click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByText("Riders must be 18 or over.")).toBeVisible();

  await page.getByLabel(/^Full name/).fill("E2E Rider");
  await page.getByLabel(/^Mobile number/).fill("98765 43210");
  await page.getByLabel(/^Email/).fill(email);
  await page.getByLabel("Some off-road or ATV riding").check();
  await page.getByRole("checkbox", { name: /18 or over/ }).check();
  await page.getByRole("checkbox", { name: /valid driving licence/ }).check();
  await page.getByRole("button", { name: /Next: Confirm/ }).click();

  await page.getByRole("button", { name: "Confirm test ride" }).click();
  await expect(page.getByText("Please agree before continuing.")).toBeVisible(); // consent is required
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Confirm test ride" }).click();

  await expect(page).toHaveURL(/\/booking\/[^/]+\?new=1/);
  await expect(page.getByRole("status").filter({ hasText: "You're booked" })).toBeVisible();
  await expect(page.locator("main dd").filter({ hasText: "Mining" }).first()).toBeVisible();

  const [mail] = await sql<{ to: string; originalTo: string; subject: string; attachments: { filename: string; contentType: string }[] }>(
    `select "to", "originalTo", subject, attachments from "EmailLog" where "originalTo" = $1 and template = 'booking.confirmed'`,
    [email],
  );
  expect(mail.to).toBe("delivered@resend.dev"); // demo mode redirects every email
  expect(mail.subject).toMatch(/^\[DEMO\] Booked: GT27 test ride/);
  expect(mail.attachments[0]).toMatchObject({ contentType: "text/calendar; charset=utf-8" });
  expect(mail.attachments[0].filename).toMatch(/^TR-[A-Z0-9]{6}\.ics$/);

  await cancelFromManagePage(page);
  const [b] = await sql<{ status: string; rows: number }>(
    `select b.status, (select count(*)::int from "SlotReservation" r where r."bookingId" = b.id) as rows from "Booking" b where b.email = $1`,
    [email],
  );
  expect(b).toEqual({ status: "CANCELLED", rows: 0 });
});

test("book a service with photos, estimate and warranty hint off; reschedule invalidates the old link", async ({ page }) => {
  const email = `e2e-svc-${uniq().toLowerCase()}@example.com`;
  await page.goto("/service");
  await page.getByRole("radio", { name: /I.ll bring it/ }).check();
  await page.getByRole("button", { name: /Next: Services/ }).click();
  await page.getByRole("checkbox", { name: /General inspection/ }).check();
  await page.getByRole("checkbox", { name: /Brake service/ }).check();
  await expect(page.getByText(/Estimate: about 2.5 h/)).toBeVisible(); // 60 + 90 minutes (test catalogue)
  await page.getByRole("button", { name: /Next: Issue/ }).click();
  await page.getByLabel(/What.s going on/).fill("Front brake feels soft after long descents.");
  await page.locator('input[type="file"]').setInputFiles({ name: "brake.png", mimeType: "image/png", buffer: PNG_1PX });
  await expect(page.getByText(/^Uploaded/)).toBeVisible();
  await page.getByRole("button", { name: /Next: Date & time/ }).click();
  await pickSlot(page);
  await page.getByRole("button", { name: /Next: Your details/ }).click();
  await page.getByLabel(/^Full name/).fill("E2E Owner");
  await page.getByLabel(/^Mobile number/).fill("9876543210");
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("button", { name: /Next: Confirm/ }).click();
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Confirm service booking" }).click();

  await expect(page).toHaveURL(/\/booking\/[^/]+\?new=1/);
  await expect(page.locator("main dd").filter({ hasText: "General inspection, Brake service" }).first()).toBeVisible();
  const [row] = await sql<{ id: string; uploads: number }>(
    `select b.id, (select count(*)::int from "Upload" u where u."bookingId" = b.id) as uploads from "Booking" b where b.email = $1`,
    [email],
  );
  expect(row.uploads).toBe(1);

  // Reschedule → new link; the old one stops working.
  const oldUrl = page.url().replace("?new=1", "");
  await page.getByRole("button", { name: "Reschedule" }).click();
  await pickSlot(page, "last");
  await page.getByRole("button", { name: "Move my booking" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Booking moved" })).toBeVisible();
  const newUrl = page.url();
  await page.goto(oldUrl);
  await expect(page.getByRole("heading", { name: "Link expired" })).toBeVisible();
  await page.goto(newUrl);
  await cancelFromManagePage(page);
});

test("double booking is blocked: the last seat goes to one customer only", async ({ browser }) => {
  // Fill all but one seat of a slot directly, then race two customers for the last one.
  const [loc] = await sql<{ id: string; resourceId: string; capacity: number; slotMinutes: number }>(
    `select l.id, l."slotMinutes", r.id as "resourceId", r.capacity from "Location" l join "Resource" r on r."locationId" = l.id and r.kind = 'TEST_RIDE' where l.active limit 1`,
  );
  const a = await browser.newPage({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const b = await browser.newPage({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  for (const p of [a, b]) {
    await p.goto("/test-ride?variant=farming");
    await p.getByRole("button", { name: /Next: Location/ }).click();
    await p.getByRole("button", { name: /Next: Date & time/ }).click();
    await p.getByRole("group", { name: "Date" }).getByRole("button").last().click();
  }
  // The slot both will want: the first time on the last bookable day with every seat free
  // (holds from earlier runs can linger for up to 10 minutes).
  const day = await lastDay(a, loc.id);
  const slots = await (await a.request.get(`/api/slots?kind=TEST_RIDE&location=${loc.id}&date=${day}`)).json();
  const slot = slots.slots.find((s: { free: number }) => s.free === loc.capacity);
  const label: string = slot.label;
  const units = Math.ceil(slots.minutes / loc.slotMinutes);
  const filler = `e2e-fill-${uniq()}`;
  // Like the engine, clear expired holds first: availability ignores them, but they
  // stay in the table until the next reservation transaction removes them.
  await sql(`delete from "SlotReservation" where "resourceId" = $1 and "bookingId" is null and "expiresAt" < (now() at time zone 'UTC')`, [loc.resourceId]);
  for (let seat = 1; seat < loc.capacity; seat++) {
    for (let u = 0; u < units; u++) {
      await sql(
        `insert into "SlotReservation" (id, "resourceId", "unitStart", seat, "holdToken", "expiresAt") values ($1, $2, ($3::timestamptz at time zone 'UTC'), $4, $5, (now() at time zone 'UTC') + interval '20 minutes')`,
        // Prisma stores DateTime as UTC in a timestamp-without-time-zone column: send ISO UTC.
        [`${filler}-${seat}-${u}`, loc.resourceId, new Date(new Date(slot.start).getTime() + u * loc.slotMinutes * 60_000).toISOString(), seat, filler],
      );
    }
  }
  try {
    // Both pages still show the slot as available (loaded before the filler).
    await a.getByRole("button", { name: new RegExp(`^${label}`) }).click();
    await expect(a.getByText(/We.re holding this slot for you/)).toBeVisible();
    await b.getByRole("button", { name: new RegExp(`^${label}`) }).click();
    await expect(b.getByRole("alert").filter({ hasText: "Someone just took that slot" })).toBeVisible();
    await expect(b.getByRole("button", { name: new RegExp(`^${label}`) })).toBeDisabled(); // now shows Full
  } finally {
    await sql(`delete from "SlotReservation" where "holdToken" = $1`, [filler]);
    // Release the test customers' own holds on that slot too.
    await sql(`delete from "SlotReservation" where "resourceId" = $1 and "bookingId" is null and "unitStart" = ($2::timestamptz at time zone 'UTC')`, [loc.resourceId, slot.start]);
    await a.close();
    await b.close();
  }
});

async function lastDay(p: Page, location: string): Promise<string> {
  const r = await (await p.request.get(`/api/slots?kind=TEST_RIDE&location=${location}`)).json();
  return r.days.at(-1);
}

test("warranty: register → check cover → claim → approve → book warranty service", async ({ page }) => {
  const vin = `E2E-${uniq()}`;
  const phone = `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const email = `e2e-wty-${uniq().toLowerCase()}@example.com`;

  await page.goto("/warranty/register");
  await page.getByLabel(/^Chassis \/ VIN number/).fill(vin);
  await page.getByLabel(/^Variant/).selectOption("farming");
  await page.getByLabel(/^Purchase date/).fill("2026-06-01");
  await page.locator('input[type="file"]').setInputFiles({ name: "invoice.pdf", mimeType: "application/pdf", buffer: PDF_MIN });
  await expect(page.getByText(/^Uploaded/)).toBeVisible();
  await page.getByLabel(/^Full name/).fill("E2E Owner");
  await page.getByLabel(/^Mobile number/).fill(phone);
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Register for warranty" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Your GT27 is registered" })).toBeVisible();

  // Cover check needs both VIN and phone.
  await page.goto(`/warranty/status?vin=${vin}`);
  await page.getByLabel(/^Registered mobile number/).fill("9999999999");
  await page.getByRole("button", { name: "Check cover" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /couldn.t find a registration/ })).toBeVisible();
  await page.getByLabel(/^Registered mobile number/).fill(phone);
  await page.getByRole("button", { name: "Check cover" }).click();
  await expect(page.getByRole("heading", { name: `Cover for ${vin}` })).toBeVisible();
  await expect(page.getByText(/Covered until/).first()).toBeVisible();

  // Raise a claim. (The cover page stays mounted but hidden after client navigation, so match visible fields only.)
  await page.getByRole("link", { name: "Raise a claim" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Raise a claim" })).toBeVisible();
  await page.getByLabel(/^Registered mobile number/).filter({ visible: true }).fill(phone);
  await page.getByLabel(/^Component/).filter({ visible: true }).selectOption("MOTOR");
  await page.getByLabel(/^What happened/).filter({ visible: true }).fill("Motor cuts out under load after about ten minutes of riding.");
  await page.getByLabel(/^Odometer/).filter({ visible: true }).fill("120");
  await page.getByRole("checkbox", { name: /I agree/ }).filter({ visible: true }).check();
  await page.getByRole("button", { name: "Submit claim" }).click();
  await expect(page).toHaveURL(/\/warranty\/claim\/[^/]+\?new=1/);
  await expect(page.getByRole("status").filter({ hasText: "Claim submitted" })).toBeVisible();
  const claimUrl = page.url();

  // Staff approval (Phase 7 replaces this with the admin panel).
  await sql(
    `with c as (update "WarrantyClaim" w set status = 'APPROVED' from "OwnedVehicle" v where w."vehicleId" = v.id and v.vin = $1 returning w.id)
     insert into "ClaimEvent" (id, "claimId", status, note) select 'e2e-' || c.id, c.id, 'APPROVED', 'E2E approval' from c`,
    [vin],
  );
  await page.goto(claimUrl);
  await expect(page.getByRole("heading", { name: "Book your warranty service" })).toBeVisible();
  await pickSlot(page);
  await page.getByRole("button", { name: "Book warranty service" }).click();
  await expect(page).toHaveURL(/\/booking\/[^/]+\?new=1/);
  await expect(page.getByText(/^WS-[A-Z0-9]{6}/).or(page.getByText(/Warranty service · WS-/))).toBeVisible();
  const [claim] = await sql<{ status: string }>(`select w.status from "WarrantyClaim" w join "OwnedVehicle" v on v.id = w."vehicleId" where v.vin = $1`, [vin]);
  expect(claim.status).toBe("SERVICE_SCHEDULED");

  // Cancelling the slot reopens booking on the claim.
  await cancelFromManagePage(page);
  await page.goto(claimUrl);
  await expect(page.getByRole("heading", { name: "Book your warranty service" })).toBeVisible();
});

test("a tampered manage link is refused", async ({ page }) => {
  await page.goto("/booking/eyJpIjoieCIsInAiOiJib29raW5nIiwidiI6MSwiZSI6OTk5OTk5OTk5OX0.forged");
  await expect(page.getByRole("heading", { name: "Link expired" })).toBeVisible();
});

test("the reminder cron needs its secret", async ({ request }) => {
  expect((await request.get("/api/cron/reminders")).status()).toBe(401);
  expect((await request.get("/api/cron/reminders", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
});

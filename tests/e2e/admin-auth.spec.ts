import { readdirSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { makeBooking, makeOrder, newEmail, signInAs, signInNew } from "./admin-fixtures";
import { randomIp, sql } from "./db";

/** Who gets into /admin. Routes are discovered from disk so a new page is covered automatically. */

const ADMIN_DIR = path.resolve(__dirname, "../../src/app/admin");
const routes = (readdirSync(ADMIN_DIR, { recursive: true }) as string[])
  .map((f) => f.replace(/\\/g, "/"))
  .filter((f) => /(^|\/)(page\.tsx|route\.ts)$/.test(f))
  .map((f) => `/admin/${f.replace(/\/?(page\.tsx|route\.ts)$/, "")}`.replace(/\/$/, "").replace("[resource]", "faq").replace("[id]", "x"));

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

test("a signed-out visitor is sent to sign in from every admin route", async ({ request }) => {
  expect(routes.length).toBeGreaterThan(18);
  for (const route of routes) {
    const res = await request.get(route, { maxRedirects: 0 });
    expect(res.status(), route).toBe(307);
    expect(res.headers().location, route).toContain("/account/sign-in");
    expect(res.headers()["x-robots-tag"], route).toContain("noindex");
  }
});

test("a signed-in customer gets a 404 on every admin route", async ({ page }) => {
  await signInNew(page, "CUSTOMER", "/account");
  for (const route of routes) {
    const res = await page.request.get(route, { maxRedirects: 0 });
    expect(res.status(), route).toBe(404);
    expect(await res.text(), route).not.toContain("THR Admin");
  }
  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Admin panel" })).toHaveCount(0);
});

test("staff get in, but not to the staff page", async ({ page }) => {
  await signInNew(page, "STAFF");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Staff" })).toHaveCount(0);
  expect((await page.request.get("/admin/staff")).status()).toBe(404);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
});

test("nobody can sign up as staff, and a new sign-in is only a customer", async ({ page, request }) => {
  const email = newEmail("intruder");
  for (const p of ["sign-up/email", "sign-in/email", "update-user", "sign-in/magic-link"]) {
    const res = await request.post(`/api/auth/${p}`, { data: { email, password: "x".repeat(16), name: "x", role: "ADMIN" }, headers: { origin: "http://localhost:3100" } });
    expect(res.status(), p).toBeGreaterThanOrEqual(400);
  }
  expect(await sql(`select 1 from "user" where email = $1`, [email])).toHaveLength(0);

  await signInAs(page, email, "/account");
  expect(await sql(`select role from "user" where email = $1`, [email])).toEqual([{ role: "CUSTOMER" }]);
});

test("a sign-in link works once", async ({ page, browser }) => {
  const { email } = await signInNew(page, "CUSTOMER", "/account");
  const [mail] = await sql<{ html: string }>(`select html from "EmailLog" where template = 'auth.sign-in' and "originalTo" = $1`, [email]);
  const link = /href="([^"]*magic-link\/verify[^"]*)"/.exec(mail.html)![1].replace(/&amp;/g, "&");
  const second = await browser.newPage();
  await second.goto(link);
  await expect(second).toHaveURL(/\/account\/sign-in\?.*error=/);
  await expect(second.getByRole("alert").filter({ hasText: "didn't work" })).toBeVisible();
  await second.close();
});

test("the account page shows only your own records", async ({ page }) => {
  const email = newEmail("mine");
  const booking = await makeBooking({ email });
  const order = await makeOrder({ email });
  const other = await makeOrder();
  await signInAs(page, email, "/account");
  await expect(page.getByRole("region", { name: "Bookings" })).toContainText(booking.ref);
  await expect(page.getByRole("region", { name: "Orders" })).toContainText(order.number);
  await expect(page.getByText(other.number)).toHaveCount(0);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("status").filter({ hasText: "signed out" })).toBeVisible();
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account\/sign-in/);
});

import { expect, test, type Page } from "@playwright/test";
import { randomIp, sql, uniq } from "./db";

/**
 * The real Razorpay test-mode checkout, end to end. Runs only with RZP_LIVE=1 and
 * real test keys (rzp_test_…) in .env.local; playwright.config.ts then skips the
 * mock and starts the app with those keys.
 *
 *   $env:RZP_LIVE="1"; npx playwright test razorpay-live --project=desktop
 *
 * Razorpay's checkout UI is theirs and changes, so the selectors here are the
 * least specific that work (test-mode netbanking → "Success"). Webhooks can't reach
 * localhost, so this proves the browser → server signature path and a real
 * test-mode refund; the webhook path is covered by tests/db/webhook.test.ts.
 */
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "desktop only");
test.skip(process.env.RZP_LIVE !== "1", "set RZP_LIVE=1 with real Razorpay test keys");
test.setTimeout(120_000);

async function payInRazorpay(page: Page) {
  const frame = page.frameLocator("iframe.razorpay-checkout-frame");
  await frame.getByText(/Netbanking/i).first().click({ timeout: 30_000 });
  await frame.getByText(/State Bank|SBI|HDFC|ICICI/i).first().click();
  const popup = page.waitForEvent("popup");
  await frame.getByRole("button", { name: /^Pay/ }).click();
  const bank = await popup;
  await bank.getByRole("button", { name: /^Success$/i }).click();
}

test("pay with Razorpay test mode, then cancel for a real test-mode refund", async ({ page }) => {
  const email = `e2e-live-${uniq().toLowerCase()}@example.com`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
  await page.goto("/shop/team-tee-test");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.goto("/checkout");
  await page.getByLabel(/^Full name/).fill("Live Test");
  await page.getByLabel(/^Mobile number/).fill("9876543210");
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Place order and pay" }).click();

  await payInRazorpay(page);
  await expect(page).toHaveURL(/\?paid=1/, { timeout: 60_000 });
  const [pay] = await sql<{ status: string; razorpayPaymentId: string }>(
    `select p.status, p."razorpayPaymentId" from "Payment" p join "Order" o on o.id = p."orderId" where o.email = $1`,
    [email],
  );
  expect(pay.status).toBe("CAPTURED");
  expect(pay.razorpayPaymentId).toMatch(/^pay_/);

  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yes, cancel" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Order cancelled" })).toContainText("refund of ₹599");
  const [refund] = await sql<{ razorpayRefundId: string }>(`select r."razorpayRefundId" from "Refund" r join "Order" o on o.id = r."orderId" where o.email = $1`, [email]);
  expect(refund.razorpayRefundId).toMatch(/^rfnd_/);
});

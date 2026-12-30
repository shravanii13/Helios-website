import { expect, test, type Page } from "@playwright/test";
import { PDF_MIN, randomIp, sql, uniq } from "./db";
import { stubRazorpayCheckout } from "./rzp";

/**
 * Phase 4 flows end to end: shop → cart → checkout → (hermetic) Razorpay → order,
 * invoice email, cancellation with refund, pre-orders, the last-unit race,
 * quotes and order tracking. They share stock in one database, so they run one
 * at a time on the desktop project.
 */
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "shop flows run on the desktop project only");

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

const stockOf = async (slug: string) => (await sql<{ stock: number }>(`select stock from "Product" where slug = $1`, [slug]))[0].stock;

async function addToCart(page: Page, slug: string, qty = 1) {
  await page.goto(`/shop/${slug}`);
  for (let i = 1; i < qty; i++) await page.getByRole("button", { name: "One more" }).click();
  await page.getByRole("button", { name: /Add to cart|Add as pre-order/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Added to cart" })).toBeVisible();
}

async function fillContact(page: Page, email: string) {
  await page.getByLabel(/^Full name/).fill("E2E Buyer");
  await page.getByLabel(/^Mobile number/).fill("9876543210");
  await page.getByLabel(/^Email/).fill(email);
}

test("browse, filter and search the shop", async ({ page }) => {
  await page.goto("/shop?subsystem=brakes");
  await expect(page.getByRole("heading", { level: 2, name: "Brakes" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Powertrain" })).toHaveCount(0);
  await page.goto("/shop");
  await page.getByLabel("Search name or part number").fill("TEST-EL-0002");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/q=TEST-EL-0002/);
  await expect(page.getByRole("link", { name: "Kill switch" })).toBeVisible();
  await expect(page.getByText("1 item match your filters")).toBeVisible();
});

test("buy an in-stock part: Razorpay payment verified on the server, stock taken, invoice emailed; cancel refunds and restocks", async ({ page }) => {
  const email = `e2e-buy-${uniq().toLowerCase()}@example.com`;
  const before = await stockOf("kill-switch-test");
  await stubRazorpayCheckout(page, "pay");
  await addToCart(page, "kill-switch-test", 2);
  await expect(page.getByRole("link", { name: /Cart, 2 items/ })).toBeVisible(); // header count

  await page.goto("/cart");
  await expect(page.getByText("₹2,400").first()).toBeVisible(); // 2 × ₹1,200 (test catalogue)
  await page.getByRole("link", { name: "Checkout" }).click();
  await fillContact(page, email);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Place order and pay" }).click();

  await expect(page).toHaveURL(/\/order\/[^/]+\?paid=1/);
  await expect(page.getByRole("status").filter({ hasText: "Payment received" })).toBeVisible();
  expect(await stockOf("kill-switch-test")).toBe(before - 2);

  const [order] = await sql<{ id: string; number: string; status: string; totalPaise: number }>(`select id, number, status, "totalPaise" from "Order" where email = $1`, [email]);
  expect(order).toMatchObject({ status: "PLACED", totalPaise: 240000 });
  const [mail] = await sql<{ subject: string; attachments: { filename: string; contentType: string }[] }>(`select subject, attachments from "EmailLog" where "relatedId" = $1 and template = 'order.paid'`, [order.id]);
  expect(mail.subject).toBe(`[DEMO] Order ${order.number}: payment received`);
  expect(mail.attachments[0]).toMatchObject({ filename: `Invoice-${order.number}.pdf`, contentType: "application/pdf" });

  // Invoice download from the order page.
  const invoice = await page.request.get(await page.getByRole("link", { name: /Download invoice/ }).getAttribute("href") as string);
  expect(invoice.headers()["content-type"]).toBe("application/pdf");
  expect((await invoice.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // Cancel before shipping → refund through Razorpay (test mode / mock) and stock goes back.
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yes, cancel" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Order cancelled" })).toContainText("refund of ₹2,400");
  expect(await stockOf("kill-switch-test")).toBe(before);
  const [refund] = await sql<{ status: string; amountPaise: number }>(`select status, "amountPaise" from "Refund" where "orderId" = $1`, [order.id]);
  expect(refund).toEqual({ status: "PROCESSED", amountPaise: 240000 });
});

test("pre-orders: pay-on-confirmation parts become a separate order, paid after staff confirm", async ({ page }) => {
  const email = `e2e-pre-${uniq().toLowerCase()}@example.com`;
  await stubRazorpayCheckout(page, "pay");
  await addToCart(page, "front-a-arm-test"); // stock 0, PAY_ON_CONFIRM
  await addToCart(page, "tie-rod-end-test"); // in stock
  await page.goto("/checkout");
  await expect(page.getByText(/becomes two orders/)).toBeVisible();
  await fillContact(page, email);
  await page.getByRole("radio", { name: /Deliver to me/ }).check();
  await page.getByLabel(/^Address line 1/).fill("1 Test Road");
  await page.getByLabel(/^City/).fill("Bengaluru");
  await page.getByLabel(/^State/).fill("Karnataka");
  await page.getByLabel(/^Pincode/).fill("560059");
  await expect(page.getByText(/Bengaluru: ₹99, about/)).toBeVisible(); // sample delivery rule
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Place order and pay" }).click();
  await expect(page).toHaveURL(/\?paid=1&preorder=/);

  const orders = await sql<{ id: string; status: string; payOnConfirm: boolean; shippingPaise: number }>(`select id, status, "payOnConfirm", "shippingPaise" from "Order" where email = $1 order by "payOnConfirm"`, [email]);
  expect(orders.map((o) => [o.status, o.payOnConfirm])).toEqual([["PLACED", false], ["PLACED", true]]);
  expect(orders.every((o) => o.shippingPaise === 9900)).toBe(true);

  await page.getByRole("link", { name: "view the pre-order" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Parts order" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay now" })).toHaveCount(0); // not until confirmed

  // Staff confirms availability (Phase 7 replaces this with the admin panel).
  await sql(`update "Order" set status = 'CONFIRMED' where id = $1`, [orders[1].id]);
  await page.reload();
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect(page).toHaveURL(/\?paid=1/);
  await expect(page.getByText(/^Paid /)).toBeVisible();

  // Put the in-stock part back for the next run (the order itself stays as a record).
  await sql(`update "Product" set stock = stock + 1 where slug = 'tie-rod-end-test'`);
});

test("two buyers, one unit left: only one order goes through", async ({ browser }) => {
  const k = uniq();
  await sql(
    `insert into "Product" (id, sku, "partNumber", slug, name, description, subsystem, "pricePaise", stock, preorder, active, images, specs, "updatedAt")
     values ($1, $2, $3, $4, $5, 'E2E race item', 'MERCHANDISE', 10000, 1, 'NONE', true, '[]', '[]', now())`,
    [`e2e-race-${k}`, `E2E-RACE-${k}`, `E2E-RACE-${k}`, `e2e-race-${k.toLowerCase()}`, `Race item ${k}`],
  );
  const slug = `e2e-race-${k.toLowerCase()}`;
  const buyers = await Promise.all([0, 1].map(() => browser.newPage({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } })));
  try {
    for (const [n, p] of buyers.entries()) {
      await stubRazorpayCheckout(p, "pay");
      await addToCart(p, slug);
      await p.goto("/checkout");
      await fillContact(p, `e2e-race-${n}-${k.toLowerCase()}@example.com`);
      await p.getByRole("checkbox", { name: /I agree/ }).check();
    }
    await Promise.all(buyers.map((p) => p.getByRole("button", { name: "Place order and pay" }).click()));
    const outcomes = await Promise.all(
      buyers.map((p) =>
        Promise.race([
          p.waitForURL(/\?paid=1/, { timeout: 15_000 }).then(() => "paid"),
          p.getByRole("alert").filter({ hasText: /just sold out|Out of stock/ }).waitFor({ timeout: 15_000 }).then(() => "sold-out"),
        ]),
      ),
    );
    expect(outcomes.sort()).toEqual(["paid", "sold-out"]);
    expect(await stockOf(slug)).toBe(0);
  } finally {
    await Promise.all(buyers.map((p) => p.close()));
    await sql(`delete from "Order" where email like $1`, [`e2e-race-%-${k.toLowerCase()}@example.com`]);
    await sql(`delete from "Product" where slug = $1`, [slug]);
  }
});

test("an unpaid order holds stock briefly, then cancels itself and restocks", async ({ page }) => {
  const email = `e2e-hold-${uniq().toLowerCase()}@example.com`;
  const before = await stockOf("brake-pad-set-test");
  await stubRazorpayCheckout(page, "dismiss");
  await addToCart(page, "brake-pad-set-test");
  await page.goto("/checkout");
  await fillContact(page, email);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Place order and pay" }).click();
  await expect(page).toHaveURL(/\?unpaid=1/);
  await expect(page.getByRole("button", { name: "Pay now" })).toBeVisible();
  expect(await stockOf("brake-pad-set-test")).toBe(before - 1);

  // Time runs out. Just viewing the part puts it back on sale; the order shows as cancelled.
  await sql(`update "Order" set "stockReservedUntil" = now() - interval '1 minute' where email = $1`, [email]);
  const orderUrl = page.url();
  await page.goto("/shop/brake-pad-set-test");
  expect(await stockOf("brake-pad-set-test")).toBe(before);
  await page.goto(orderUrl);
  await expect(page.getByRole("heading", { level: 1, name: "Order cancelled" })).toBeVisible();
});

test("request a quote, receive it, accept and pay", async ({ page }) => {
  const email = `e2e-rfq-${uniq().toLowerCase()}@example.com`;
  await stubRazorpayCheckout(page, "pay");
  await page.goto("/parts/quote");
  await page.getByLabel(/^Item 1: description/).fill("Custom front A-arm, 4130 steel");
  await page.getByLabel(/^Qty/).fill("4");
  await page.getByRole("button", { name: "Add another item" }).click();
  await page.getByLabel(/^Item 2: description/).fill("Spare rod ends");
  await page.getByLabel(/^Qty/).nth(1).fill("8");
  await page.locator('input[type="file"]').setInputFiles({ name: "drawing.pdf", mimeType: "application/pdf", buffer: PDF_MIN });
  await expect(page.getByText(/^Uploaded/)).toBeVisible();
  await page.getByLabel(/^Full name/).fill("E2E Team");
  await page.getByLabel(/^Mobile number/).fill("9876543210");
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Request a quote" }).click();
  await expect(page).toHaveURL(/\/quote\/[^/]+\?new=1/);
  await expect(page.getByRole("status").filter({ hasText: "Request sent" })).toBeVisible();
  const quoteUrl = page.url();

  // Staff quotes (Phase 7 replaces this with the admin panel).
  await sql(
    `update "QuoteRequest" set status = 'QUOTED', "quotedItems" = $2::jsonb, "quotedTotalPaise" = 3600000, "validUntil" = now() + interval '14 days' where email = $1`,
    [email, JSON.stringify([{ description: "Custom front A-arm, 4130 steel", qty: 4, unitPricePaise: 800000, leadTimeDays: 21 }, { description: "Spare rod ends", qty: 8, unitPricePaise: 50000, leadTimeDays: null }])],
  );
  await page.goto(quoteUrl);
  await expect(page.getByRole("heading", { name: "Our quote", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Accept and pay" }).click();
  await expect(page).toHaveURL(/\/order\/[^/]+\?paid=1/);
  const [q] = await sql<{ status: string }>(`select status from "QuoteRequest" where email = $1`, [email]);
  expect(q.status).toBe("PAID");
});

test("track an order by number and email or phone", async ({ page }) => {
  const [o] = await sql<{ number: string; email: string }>(`select number, email from "Order" where email like 'e2e-buy-%' order by "createdAt" desc limit 1`);
  await page.goto("/orders/track");
  await page.getByLabel(/^Order number/).fill(o.number);
  await page.getByLabel(/^Email or mobile number/).fill("someone-else@example.com");
  await page.getByRole("button", { name: "Track order" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "couldn't find an order" })).toBeVisible();
  await page.getByLabel(/^Email or mobile number/).fill(o.email);
  await page.getByRole("button", { name: "Track order" }).click();
  await expect(page).toHaveURL(/\/order\//);
  await expect(page.getByText(`Order ${o.number}`)).toBeVisible();
});

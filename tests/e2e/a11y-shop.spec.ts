import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Accessibility of the Phase 4 pages at both viewports (read-only: nothing is bought). */
for (const path of ["/shop", "/shop/kill-switch-test", "/shop/front-a-arm-test", "/cart", "/checkout", "/parts", "/parts/quote", "/orders/track", "/order/not-a-real-token", "/quote/not-a-real-token"]) {
  test(`no axe violations on ${path}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}

test("cart quantity controls work from the keyboard", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
  await page.goto("/shop/team-tee-test");
  await page.getByRole("button", { name: "Add to cart" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Added to cart" })).toBeVisible();
  await page.goto("/cart");
  const more = page.getByRole("button", { name: /^One more Team tee/ });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: /^Quantity of Team tee/ }).locator("output")).toHaveText("2");
  await expect(page.getByRole("link", { name: /Cart, 2 items/ })).toBeVisible();
});

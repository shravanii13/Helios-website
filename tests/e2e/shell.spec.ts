import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const isMobile = (name: string) => name === "mobile";

test.describe("site shell", () => {
  test("home shows the demo banner, GT27 hero, variant cards with no sample labels and footer", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("demo-banner")).toContainText("No real sales or bookings");
    await expect(page.getByRole("heading", { level: 1, name: "GT27" })).toBeVisible();

    const cards = page.getByRole("list").filter({ has: page.getByRole("heading", { name: /^(Mining|Defence|Farming)$/ }) });
    await expect(cards.getByRole("listitem")).toHaveCount(3);
    await expect(page.getByText(/\bsample\b/i)).toHaveCount(0);
    await expect(page.getByText("₹7.2 L")).toBeVisible();

    const footer = page.getByRole("contentinfo");
    await expect(footer).toContainText("20 Years of Helios");
    await expect(footer).toContainText("Mysore Road");
    for (const l of ["Privacy", "Terms", "Refunds & cancellations", "Shipping & delivery"])
      await expect(footer.getByRole("link", { name: l })).toBeVisible();
  });

  test("skip link moves focus to main content", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
  });

  test("navigation works by keyboard", async ({ page }, info) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    if (isMobile(info.project.name)) {
      const open = page.getByRole("button", { name: "Open menu" });
      await open.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("link", { name: "Variants" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(open).toBeFocused();
    } else {
      const vehicle = page.getByRole("button", { name: "Vehicle" });
      await vehicle.focus();
      await page.keyboard.press("Enter");
      await expect(vehicle).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByRole("link", { name: /Specs/ })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(vehicle).toHaveAttribute("aria-expanded", "false");
      await expect(vehicle).toBeFocused();
    }
  });

  test("legal pages exist and are marked as unreviewed templates", async ({ page }) => {
    for (const slug of ["privacy", "terms", "refunds", "shipping"]) {
      const res = await page.goto(`/legal/${slug}`);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole("note")).toContainText("Template, not yet reviewed");
    }
    await page.goto("/legal/privacy");
    await expect(page.getByRole("heading", { name: "Your rights" })).toBeVisible();
  });

  test("FAQ anchors resolve and unknown pages get the branded 404", async ({ page }) => {
    await page.goto("/faq#is-this-live");
    await expect(page.locator("#is-this-live")).toContainText("concept demo");
    const res = await page.goto("/definitely-not-a-page");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Wrong turn" })).toBeVisible();
  });

  test("styleguide form shows failure, then success, states", async ({ page }) => {
    await page.goto("/styleguide");
    await page.getByRole("button", { name: "Submit (demo)" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "We couldn't submit that" })).toBeVisible();
    await expect(page.getByText("Please agree before continuing.")).toBeVisible();
    await page.getByRole("checkbox", { name: /I agree to Team Helios Racing/ }).check();
    await page.getByRole("button", { name: "Submit (demo)" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Booked (demo)" })).toBeVisible();
  });

  for (const path of ["/", "/faq", "/contact", "/legal/privacy", "/styleguide"]) {
    test(`no axe violations on ${path}`, async ({ page }) => {
      // Reduced motion: axe must not sample text mid fade-in.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }

  test("no console errors on the home page", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });
});

/** Nothing on the main pages scrolls sideways (tables scroll inside their own box). */
for (const path of ["/", "/vehicles", "/vehicles/variants", "/vehicles/configure", "/vehicles/specs", "/test-ride", "/service", "/warranty", "/warranty/claim", "/shop", "/shop/front-a-arm-test", "/cart", "/checkout", "/parts", "/parts/quote", "/orders/track", "/faq", "/contact", "/legal/privacy"]) {
  test(`no horizontal overflow on ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { sw, cw, culprits } = await page.evaluate(() => {
      const cw = document.documentElement.clientWidth;
      const culprits = [...document.querySelectorAll("body *")]
        .filter((el) => el.getBoundingClientRect().right > cw + 1 && !el.parentElement?.closest(".overflow-x-auto"))
        .slice(-3)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 4).join(".")} "${(el.textContent ?? "").trim().slice(0, 30)}"`);
      return { sw: document.documentElement.scrollWidth, cw, culprits };
    });
    expect(sw, `page is ${sw}px wide in a ${cw}px viewport: ${culprits.join(" | ")}`).toBeLessThanOrEqual(cw);
  });
}

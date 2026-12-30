import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { sql } from "./db";

test.describe("Phase 2: vehicle pages", () => {
  test("GT27 overview loads the 3D model with its hotspots, and part buttons open spec groups", async ({ page, isMobile }) => {
    await page.goto("/vehicles");
    await expect(page.getByRole("heading", { level: 1, name: "GT27" })).toBeVisible();
    const viewer = page.locator("model-viewer");
    if (isMobile) {
      // Phones get the still image until they ask for the model.
      await expect(viewer).toHaveCount(0);
      await page.getByRole("button", { name: "Load 3D model" }).click();
    }
    await viewer.scrollIntoViewIfNeeded();
    await expect(viewer).toHaveJSProperty("src", "/models/gt27.glb");
    // The GLB really decodes and renders, not just the element appearing.
    await expect.poll(() => viewer.evaluate((el) => (el as unknown as { loaded?: boolean }).loaded), { timeout: 30_000 }).toBe(true);
    await expect(viewer.getByRole("button", { name: "Battery pack: show specs" })).toBeAttached();
    await expect(viewer.getByRole("button", { name: /^Motor/ })).toHaveCount(0); // no motor part in the CAD yet

    await page.getByRole("button", { name: "Brakes", exact: true }).click();
    const panel = page.locator("#part-panel");
    await expect(panel.getByRole("heading", { name: /Brakes/ })).toBeVisible();
    await expect(panel.getByText("Disc diameter")).toBeVisible();
    await expect(panel.getByRole("link", { name: /All brakes specs/ })).toHaveAttribute("href", /\/gt27\/specs\?v=mining#brakes/);
  });

  test("without WebGL the car picture stays up instead of an empty viewer", async ({ page, isMobile }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string, options?: unknown) => unknown;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
        return type.includes("webgl") ? null : real.call(this, type, options);
      } as HTMLCanvasElement["getContext"];
    });
    await page.goto("/");
    if (isMobile) await page.getByRole("button", { name: "Load 3D model" }).click();
    await expect(page.getByText("3D view unavailable in this browser")).toBeVisible();
    await expect(page.getByRole("img", { name: "GT27, rendered from the 3D model" })).toBeVisible();
    await expect(page.locator("model-viewer")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Load 3D model" })).toHaveCount(0);
  });

  test("compare table highlights differences and can hide identical rows", async ({ page }) => {
    await page.goto("/vehicles/variants");
    const table = page.getByRole("table");
    await expect(table.getByRole("columnheader", { name: /Farming/ })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: /Defence/ })).toBeVisible();

    // Peak power differs between variants (8 / 10 / 12 kW in the test catalogue).
    await expect(table.getByRole("rowheader", { name: /Motor peak power \(differs\)/ })).toBeVisible();
    const before = await table.getByRole("row").count();
    await page.getByLabel(/Show only differences/).check();
    const after = await table.getByRole("row").count();
    expect(after).toBeLessThanOrEqual(before);
    await expect(table.getByRole("rowheader", { name: /^Motor$/ })).toHaveCount(0); // TBC everywhere → not listed at all

    // Limit: 2–3 variants. Unticking down to two locks the last two.
    await page.getByLabel("Defence").uncheck();
    await expect(page.getByLabel("Farming")).toBeDisabled();
    await expect(table.getByRole("columnheader", { name: /Defence/ })).toHaveCount(0);
  });

  test("configurator keeps state in the URL, recomputes the total and shows an indicative EMI", async ({ page }) => {
    await page.goto("/vehicles/configure");
    // Mining is the default, so pick another variant first to see the URL change.
    await page.getByRole("radio", { name: /Defence/ }).check();
    await expect(page).toHaveURL(/v=defence/);
    await page.getByRole("radio", { name: /Mining/ }).check();
    await expect(page).toHaveURL(/v=mining/);
    await page.getByRole("button", { name: /Next: Colour/ }).click();
    await page.getByRole("radio", { name: /GT Red/ }).check();
    await expect(page).toHaveURL(/c=gt-red/);
    await page.getByRole("button", { name: /Next: Add-ons/ }).click();
    await page.getByRole("checkbox", { name: /Race seat upgrade/ }).check();
    await expect(page).toHaveURL(/a=race-seat/);
    await page.getByRole("button", { name: /Next: Summary/ }).click();

    // 7,20,000 (confirmed) + 15,000 + 12,000 (test catalogue) = 7,47,000
    await expect(page.getByText("₹7,47,000").first()).toBeVisible();
    await expect(page.getByText("Indicative only. Final rates and approval depend on the lender.")).toBeVisible();
    await expect(page.locator("#cfg-step").getByRole("link", { name: "Book a test ride" })).toHaveAttribute("href", "/test-ride?variant=mining");

    // A shared link restores the same build.
    const url = page.url();
    await page.goto(url);
    await expect(page.getByText("₹7,47,000").first()).toBeVisible();
  });

  test("configurator shows the selected variant's concept render when the 3D model can't load", async ({ page, isMobile }) => {
    await page.route("**/models/gt27.glb", (route) => route.abort());
    await page.goto("/vehicles/configure?s=colour");
    if (isMobile) await page.getByRole("button", { name: "Load 3D model" }).click();
    const render = page.locator("figure", { hasText: "Concept render" }).first().locator("img");
    await expect(render).toHaveAttribute("src", /variant-mining/);
    await expect(page.getByText("The 3D model didn’t load")).toBeVisible();

    await page.getByRole("button", { name: /Variant$/ }).first().click();
    await page.getByRole("radio", { name: /Defence/ }).check();
    await expect(render).toHaveAttribute("src", /variant-defence/);
  });

  test("picking a colour repaints the frame of the 3D model", async ({ page, isMobile }) => {
    await page.goto("/vehicles/configure?s=colour");
    if (isMobile) await page.getByRole("button", { name: "Load 3D model" }).click();
    const viewer = page.locator("model-viewer");
    await viewer.scrollIntoViewIfNeeded();
    const paint = () =>
      viewer.evaluate((el) => {
        const m = (el as unknown as { model?: { materials: { name: string; pbrMetallicRoughness: { baseColorFactor: number[] } }[] } }).model;
        return m?.materials.find((x) => x.name === "body_paint")?.pbrMetallicRoughness.baseColorFactor.join(",");
      });
    await expect.poll(paint, { timeout: 30_000 }).toBeTruthy();
    const seen = new Set([await paint()]);
    for (const name of [/Asphalt Black/, /GT Red/]) {
      const before = await paint();
      await page.getByRole("radio", { name }).check();
      await expect.poll(paint).not.toBe(before);
      seen.add(await paint());
    }
    expect(seen.size).toBe(3);
  });

  test("talk-to-sales validates on the server, then saves the lead", async ({ page }) => {
    // A fresh client IP per run, so repeated runs don't trip the (real) 5-per-10-minutes rate limit.
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
    await page.goto("/vehicles/configure?v=farming&c=helios-yellow&s=summary");
    await page.getByRole("button", { name: "Talk to sales" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Send to sales" }).click();
    await expect(dialog.getByRole("alert")).toContainText("We couldn't send that");
    await expect(dialog.getByText("Enter your name.")).toBeVisible();
    await expect(dialog.getByText("Please agree before continuing.")).toBeVisible();

    await dialog.getByLabel(/^Name/).fill("E2E Tester");
    await dialog.getByLabel(/^Mobile number/).fill("98765 43210");
    await dialog.getByLabel(/^Email/).fill("e2e@example.com");
    await dialog.getByRole("checkbox", { name: /I agree/ }).check();
    await dialog.getByRole("button", { name: "Send to sales" }).click();
    await expect(dialog.getByRole("status")).toContainText("Thanks, we've got your request");
  });

  test("talk-to-sales stops after five requests from one connection", async ({ page }) => {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
    await page.goto("/vehicles/configure?v=farming&c=helios-yellow&s=summary");
    await page.getByRole("button", { name: "Talk to sales" }).click();
    const dialog = page.getByRole("dialog");
    for (let i = 1; i <= 6; i++) {
      await dialog.getByLabel(/^Name/).fill("E2E Limit");
      await dialog.getByLabel(/^Mobile number/).fill("98765 43210");
      await dialog.getByLabel(/^Email/).fill("limit@e2e.test");
      await dialog.getByRole("checkbox", { name: /I agree/ }).check();
      await dialog.getByRole("button", { name: "Send to sales" }).click();
      if (i === 6) break;
      await expect(dialog.getByRole("status")).toContainText("Thanks, we've got your request");
      // Reopen for a fresh form.
      await page.reload();
      await page.getByRole("button", { name: "Talk to sales" }).click();
    }
    await expect(dialog.getByRole("alert")).toContainText("Too many requests");
    await sql(`delete from "Lead" where email = $1`, ["limit@e2e.test"]);
  });

  test("specs page switches variant via ?v= and offers a PDF", async ({ page, request }) => {
    await page.goto("/vehicles/specs?v=defence");
    await expect(page.getByRole("heading", { level: 2, name: /Defence/ })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Spec groups" }).getByRole("link", { name: "Brakes" })).toBeVisible();
    await page.getByRole("link", { name: "Farming" }).click();
    await expect(page).toHaveURL(/v=farming/);
    await expect(page.getByRole("heading", { level: 2, name: /Farming/ })).toBeVisible();

    const res = await request.get("/api/spec-sheet/farming");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    const body = await res.body();
    expect(body.subarray(0, 5).toString()).toBe("%PDF-");
    expect((await request.get("/api/spec-sheet/nope")).status()).toBe(404);
  });

  for (const path of ["/vehicles", "/vehicles/variants", "/vehicles/configure?s=summary", "/vehicles/specs"]) {
    test(`no axe violations on ${path}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
});

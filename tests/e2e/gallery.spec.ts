import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const axe = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
};

const main = (g: Locator) => g.locator("[data-gallery-stage] img").first();

/** A finger drag across the picture, sent as the pointer events the gallery listens for. */
async function swipe(stage: Locator, dx: number, dy = 0) {
  const at = { pointerId: 1, pointerType: "touch", isPrimary: true, bubbles: true };
  await stage.dispatchEvent("pointerdown", { ...at, clientX: 200, clientY: 100 });
  await stage.dispatchEvent("pointerup", { ...at, clientX: 200 + dx, clientY: 100 + dy });
}

test.describe("variant gallery with several pictures (fixture)", () => {
  let gallery: Locator;
  test.beforeEach(async ({ page }) => {
    await page.goto("/gallery-fixture");
    gallery = page.getByRole("region", { name: "Several images" });
    await page.waitForLoadState("networkidle"); // hydrated before we click
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture two"); // the hero comes first
    await expect(gallery.getByText("Concept render", { exact: true })).toBeVisible();
  });

  test("arrows step through the pictures and wrap round", async () => {
    await gallery.getByRole("button", { name: "Next image" }).click();
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture one");
    await gallery.getByRole("button", { name: "Previous image" }).click();
    await gallery.getByRole("button", { name: "Previous image" }).click();
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture three");
    await expect(gallery.getByRole("status")).toContainText("Image 3 of 3");
  });

  test("a sideways swipe changes picture; a vertical drag or a tiny one doesn't", async ({ page }) => {
    const stage = gallery.locator("[data-gallery-stage]");
    await swipe(stage, -120);
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture one");
    await swipe(stage, 120);
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture two");
    await swipe(stage, -20);
    await swipe(stage, -60, 200);
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture two");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("thumbnails (dots on phones) jump to a picture and mark the current one", async ({ isMobile }) => {
    const shown = gallery.getByRole("list", { name: isMobile ? "Choose image" : "Thumbnails" });
    const hidden = gallery.locator(`ul[aria-label="${isMobile ? "Thumbnails" : "Choose image"}"]`);
    await expect(hidden).toBeHidden();
    const third = shown.getByRole("button", { name: /^Show image 3/ });
    await third.click();
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture three");
    await expect(third).toHaveAttribute("aria-current", "true");
    await expect(shown.locator("[aria-current]")).toHaveCount(1);
  });

  test("arrow keys, Home and End work with visible focus, also in the lightbox", async ({ page }) => {
    const next = gallery.getByRole("button", { name: "Next image" });
    await next.focus();
    await page.keyboard.press("ArrowRight");
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture one");
    await page.keyboard.press("End");
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture three");
    await page.keyboard.press("Home");
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture two");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(next).toBeFocused();
    expect(await next.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");

    const enlarge = gallery.getByRole("button", { name: /open larger view/ });
    await enlarge.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Several images" });
    await expect(dialog.getByText("Concept render", { exact: true })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(main(dialog)).toHaveAttribute("alt", "Fixture picture one"); // one step, not two
    await axe(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(enlarge).toBeFocused();
  });

  test("never advances on its own", async ({ page }) => {
    await page.waitForTimeout(3000);
    await expect(main(gallery)).toHaveAttribute("alt", "Fixture picture two");
  });

  test("a single picture has no arrows or thumbnails", async ({ page }) => {
    const single = page.getByRole("region", { name: "Single images" });
    await expect(single.getByText("Concept render", { exact: true })).toBeVisible();
    await expect(single.getByRole("button")).toHaveCount(1); // only "open larger view"
    await expect(single.getByRole("list")).toHaveCount(0);
  });

  test("no axe violations", async ({ page }) => {
    await axe(page);
  });
});

test.describe("variant galleries on the real pages", () => {
  for (const slug of ["mining", "defence", "farming"]) {
    test(`${slug}: specs page and configurator summary show its render, then its CAD view, each labelled`, async ({ page }) => {
      for (const url of [`/vehicles/specs?v=${slug}`, `/vehicles/configure?v=${slug}&s=summary`]) {
        await page.goto(url);
        const g = page.getByRole("region", { name: new RegExp(`^${slug} images$`, "i") });
        await expect(main(g)).toHaveAttribute("src", new RegExp(`variant-${slug}-`));
        await expect.poll(() => main(g).evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        await expect(g.getByText("Concept render", { exact: true })).toBeVisible();
        await expect(g.getByText("CAD view", { exact: true })).toHaveCount(0);

        await page.waitForLoadState("networkidle"); // hydrated before we click
        await g.getByRole("button", { name: "Next image" }).click();
        await expect(main(g)).toHaveAttribute("src", `/photos/variant-${slug}-cad-1600.webp`);
        await expect(main(g)).toHaveAttribute("alt", new RegExp(`^GT27 ${slug} variant CAD view, with `, "i"));
        await expect.poll(() => main(g).evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        await expect(g.getByText("CAD view", { exact: true })).toBeVisible();
        await expect(g.getByText("Concept render", { exact: true })).toHaveCount(0);

        await g.getByRole("button", { name: /open larger view/ }).click();
        const dialog = page.getByRole("dialog", { name: new RegExp(`^${slug} images$`, "i") });
        await expect(dialog.getByText("CAD view", { exact: true })).toBeVisible();
        await axe(page);
        await page.keyboard.press("ArrowRight"); // wraps back to the render
        await expect(dialog.getByText("Concept render", { exact: true })).toBeVisible();
        await page.keyboard.press("Escape");
      }
    });
  }

  test("layout holds at 375, 768 and 1440 px", async ({ page, isMobile }) => {
    test.skip(isMobile, "sets its own widths");
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const url of ["/gallery-fixture", "/vehicles/specs?v=farming", "/vehicles/configure?v=defence&s=summary", "/vehicles/variants"]) {
        await page.goto(url);
        await expect(page.getByText("Concept render").first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${url} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  });
});

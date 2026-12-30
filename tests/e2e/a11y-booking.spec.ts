import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Accessibility of the Phase 3 pages at both viewports (read-only: nothing is booked). */
for (const path of ["/test-ride", "/service", "/warranty", "/warranty/register", "/warranty/status", "/warranty/claim", "/booking/not-a-real-token"]) {
  test(`no axe violations on ${path}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}

test("the test-ride slot picker is reachable by keyboard", async ({ page }) => {
  await page.goto("/test-ride?variant=farming");
  await page.getByRole("button", { name: /Next: Location/ }).click();
  await page.getByRole("button", { name: /Next: Date & time/ }).click();
  const firstDay = page.getByRole("group", { name: "Date" }).getByRole("button").first();
  await firstDay.focus();
  await page.keyboard.press("Enter");
  await expect(firstDay).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /left$|Full$/ }).first()).toBeVisible();
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { randomIp, sql, uniq } from "./db";

/**
 * Finance page and EMI calculator (PROMPT.md §4.9). Expected figures assume the
 * Mining price of ₹7,20,000 and the test loan at 9–14% with 10% minimum down.
 */
const INDICATIVE = "Indicative only. Final rates and approval depend on the lender.";

test("shows each option, marks figures indicative, and names no unconfirmed partner", async ({ page }) => {
  await page.goto("/finance?v=mining");
  for (const name of ["Pay in full", "Vehicle loan", "Card / NBFC EMI"]) {
    await expect(page.getByRole("heading", { level: 3, name })).toBeVisible();
  }
  await expect(page.getByText(INDICATIVE).first()).toBeVisible();
  await expect(page.getByText("Example Lender")).toHaveCount(0);
});

test("calculates the EMI and keeps inputs inside the published limits", async ({ page }) => {
  await page.goto("/finance?v=mining");
  const emi = page.getByTestId("emi");
  // ₹7,20,000, 10% down, 60 months at 11.5%.
  await expect(page.getByLabel("Vehicle price (₹)")).toHaveValue("720000");
  await expect(emi).toContainText("₹14,252");
  await expect(page.getByTestId("principal")).toHaveText("₹6,48,000");
  await expect(page.getByTestId("payable")).toHaveText("₹8,55,120");
  await expect(page.getByTestId("interest")).toHaveText("₹2,07,120");

  await page.getByLabel("Tenure").selectOption("12");
  await expect(emi).not.toContainText("₹14,252");

  // Typing less than the minimum down payment is raised to 10%.
  const down = page.getByLabel("Down payment in rupees");
  await down.fill("100");
  await down.blur();
  await expect(down).toHaveValue("72000");
  await expect(page.getByTestId("principal")).toHaveText("₹6,48,000");

  // Switching option uses that option's tenures and minimum.
  await page.getByRole("radio", { name: "Card / NBFC EMI" }).check();
  await expect(page.getByLabel("Tenure")).toHaveValue("24");
  await expect(down).toHaveValue("0");
});

test("the configurator carries its price into the calculator", async ({ page }) => {
  await page.goto("/vehicles/configure?v=mining&s=summary");
  await page.getByRole("link", { name: "Explore finance" }).click();
  await expect(page).toHaveURL(/\/finance\?v=mining/);
  await expect(page.getByLabel("Vehicle price (₹)")).toHaveValue("720000");
});

test("finance callback saves only contact details and the build, and emails", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
  const email = `e2e-fin-${uniq().toLowerCase()}@example.com`;
  await page.goto("/finance?v=mining");
  const form = page.getByRole("region", { name: "Get a finance callback" });
  await form.getByRole("button", { name: "Request a callback" }).click();
  await expect(form.getByRole("alert")).toContainText("check the highlighted");
  await form.getByLabel("Name").fill("E2E Finance");
  await form.getByLabel("Mobile number").fill("9876543210");
  await form.getByLabel("Email").fill(email);
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Request a callback" }).click();
  await expect(form.getByRole("status")).toContainText("Thanks");

  const [lead] = await sql<{ id: string; type: string; financeOptionId: string; config: { scenario: { emiPaise: number } } }>(`select id, type, "financeOptionId", config from "Lead" where email = $1`, [email]);
  expect(lead.type).toBe("FINANCE");
  expect(lead.financeOptionId).toBeTruthy();
  expect(lead.config.scenario.emiPaise).toBe(14_252_00);
  const mails = await sql(`select template from "EmailLog" where "relatedId" = $1 order by template`, [lead.id]);
  expect(mails.map((m) => m.template)).toEqual(["lead.finance.ack", "staff.lead.finance"]);
});

test("finance page has no axe violations and doesn't scroll sideways", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/finance?v=mining");
  await expect(page.getByTestId("emi")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw).toBeLessThanOrEqual(cw);
});

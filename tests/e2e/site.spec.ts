import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { sql } from "./db";

/** Every page a visitor can open without a token (PROMPT.md §7). */
const PAGES = [
  "/", "/vehicles", "/vehicles/variants", "/vehicles/configure", "/vehicles/specs",
  "/test-ride", "/service",
  "/warranty", "/warranty/register", "/warranty/status", "/warranty/claim",
  "/shop", "/cart", "/checkout", "/parts", "/parts/quote", "/orders/track",
  "/finance", "/account/sign-in", "/faq", "/contact",
  "/legal/privacy", "/legal/terms", "/legal/refunds", "/legal/shipping",
];

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("every public page: no console errors, nothing blocked, no axe violations, no sideways scroll", async ({ page }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  let at = "";
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${at} console: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`${at} crash: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${at} ${r.status()} ${r.url()}`); });
  await page.exposeFunction("__csp", (v: string) => problems.push(`${at} CSP blocked: ${v}`));
  await page.addInitScript(() => {
    addEventListener("securitypolicyviolation", (e) => (window as unknown as { __csp(v: string): void }).__csp(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.emulateMedia({ reducedMotion: "reduce" });

  const [product] = await sql<{ slug: string }>(`select slug from "Product" where active order by slug limit 1`);
  for (const path of [...PAGES, `/shop/${product.slug}`]) {
    at = path;
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const axe = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    for (const v of axe.violations) problems.push(`${path} axe ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    const wider = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wider > 0) problems.push(`${path} scrolls sideways by ${wider}px`);
  }
  expect(problems).toEqual([]);
});

test("security headers are sent", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("old GT26 addresses redirect permanently to GT27, keeping the query", async ({ request }) => {
  for (const rest of ["", "/variants", "/specs?v=defence", "/configure?v=mining&s=summary"]) {
    const res = await request.get(`/gt26${rest}`, { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers().location).toBe(`/vehicles${rest}`);
  }
});

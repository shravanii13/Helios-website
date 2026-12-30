/**
 * npm run screenshots [-- /route /route2]
 * Full-page screenshots at 375 / 768 / 1440 px into .tmp/screens/ (gitignored),
 * for the visual review PROMPT.md §7 asks for. Needs the site running on
 * SCREENSHOT_BASE (default http://localhost:3000). To capture /account and /admin
 * too, set SCREENSHOT_LINK to an unused sign-in link (from `npm run admin:create`).
 */
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = process.env.SCREENSHOT_BASE ?? "http://localhost:3000";
const link = process.env.SCREENSHOT_LINK;
const defaults = [
  "/", "/vehicles", "/vehicles/variants", "/vehicles/configure", "/vehicles/specs", "/test-ride", "/service",
  "/warranty", "/warranty/register", "/warranty/status", "/warranty/claim",
  "/shop", "/cart", "/checkout", "/parts", "/parts/quote", "/orders/track",
  "/finance", "/account/sign-in", "/faq", "/contact", "/legal/privacy", "/legal/terms", "/legal/refunds", "/legal/shipping",
  "/styleguide", "/does-not-exist",
  ...(link
    ? ["/account", "/admin", "/admin/calendar", "/admin/jobs", "/admin/claims", "/admin/orders", "/admin/quotes", "/admin/catalogue",
       "/admin/catalogue/products", "/admin/leads", "/admin/chat", "/admin/outbox", "/admin/audit", "/admin/staff"]
    : []),
];
const routes = process.argv.slice(2).length ? process.argv.slice(2) : defaults;
const widths = [375, 768, 1440];
const out = path.resolve(".tmp/screens");

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
let session: Awaited<ReturnType<Awaited<ReturnType<typeof browser.newContext>>["storageState"]>> | undefined;
if (link) {
  const ctx = await browser.newContext();
  await (await ctx.newPage()).goto(link, { waitUntil: "networkidle" });
  session = await ctx.storageState();
  await ctx.close();
}
for (const width of widths) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", deviceScaleFactor: 1, storageState: session });
  const page = await ctx.newPage();
  for (const route of routes) {
    await page.goto(base + route, { waitUntil: "networkidle" });
    // Scroll through once so lazy images below the fold load before capture.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForLoadState("networkidle");
    // Windows filenames can't contain ? & = etc.
    const name = `${route === "/" ? "home" : route.slice(1).replace(/[^a-z0-9-]+/gi, "_").slice(0, 60)}@${width}.png`;
    await page.screenshot({ path: path.join(out, name), fullPage: true });
    console.log("✓", name);
  }
  await ctx.close();
}
await browser.close();

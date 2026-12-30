import { readFileSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { E2E_RZP } from "./tests/e2e/rzp";

const PORT = Number(process.env.E2E_PORT ?? 3100);
/** RZP_LIVE=1 runs against the real Razorpay test mode with the keys in .env.local. */
const LIVE = process.env.RZP_LIVE === "1";

/**
 * E2E runs against a production build (`npm run build` first).
 * By default Razorpay is hermetic: a local mock of its API plus test-only keys
 * (process env overrides .env.local), so runs don't depend on network or real keys.
 */
export default defineConfig({
  testDir: "tests/e2e",
  // Seeds a filled-in test catalogue; teardown puts data/ back.
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  testIgnore: LIVE ? [] : ["**/razorpay-live.spec.ts"],
  fullyParallel: true,
  // The local database (prisma dev) garbles replies under many parallel connections.
  workers: 2,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Headless Chrome draws the 3D car on the CPU; without this it spins non-stop and starves other tests.
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 375, height: 812 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    ...(LIVE
      ? []
      : [
          {
            command: `node tests/mocks/razorpay-api.mjs ${E2E_RZP.apiPort}`,
            url: `http://localhost:${E2E_RZP.apiPort}/health`,
            reuseExistingServer: !process.env.CI,
            timeout: 20_000,
            ignoreHTTPSErrors: true,
          },
        ]),
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      // The chatbot always runs on the scripted mock here: tests need no Anthropic key and spend nothing.
      // Sign-in links and signed links must point at this server, not the dev port.
      env: LIVE
        ? { TRUST_TEST_IP_HEADER: "1", CHAT_MOCK: "1", E2E_FIXTURES: "1", E2E_SHIPPING_RULES: readFileSync("tests/fixtures/datasheet/data/shipping.json", "utf8"), BETTER_AUTH_URL: `http://localhost:${PORT}`, SITE_URL: `http://localhost:${PORT}` }
        : {
            TRUST_TEST_IP_HEADER: "1",
            CHAT_MOCK: "1",
            E2E_FIXTURES: "1",
            // Test delivery fees; the real ones are still to be confirmed.
            E2E_SHIPPING_RULES: readFileSync("tests/fixtures/datasheet/data/shipping.json", "utf8"),
            BETTER_AUTH_URL: `http://localhost:${PORT}`,
            SITE_URL: `http://localhost:${PORT}`,
            RAZORPAY_KEY_ID: E2E_RZP.keyId,
            RAZORPAY_KEY_SECRET: E2E_RZP.keySecret,
            RAZORPAY_WEBHOOK_SECRET: E2E_RZP.webhookSecret,
            RAZORPAY_API_BASE: `http://localhost:${E2E_RZP.apiPort}/v1`,
          },
    },
  ],
});

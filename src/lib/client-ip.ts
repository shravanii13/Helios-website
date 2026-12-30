import { ipAddress } from "@vercel/functions";

/**
 * The caller's IP, taken only from a header the host itself sets.
 *
 * - On Vercel: `ipAddress()`, which reads the x-real-ip that Vercel overwrites.
 * - Anywhere else there is no header we can trust, so every caller shares one
 *   bucket ("unknown"). Stricter, never looser. Self-hosting behind a proxy
 *   needs its own rule here.
 * - Tests only: `TRUST_TEST_IP_HEADER=1` in demo mode lets the test suite pose
 *   as different visitors with X-Forwarded-For. It is ignored on Vercel.
 */
export function clientIp(headers: Headers, env: Record<string, string | undefined> = process.env): string {
  if (env.VERCEL) return ipAddress(headers) || "unknown";
  if (env.TRUST_TEST_IP_HEADER === "1" && env.DEMO_MODE !== "false") {
    return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  }
  return "unknown";
}

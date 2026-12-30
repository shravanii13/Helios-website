import { describe, expect, it } from "vitest";
import { clientIp } from "@/lib/client-ip";

const spoofed = new Headers({ "x-forwarded-for": "1.2.3.4" });

describe("client IP for rate limits", () => {
  it("never believes X-Forwarded-For off Vercel", () => {
    expect(clientIp(spoofed, {})).toBe("unknown");
    expect(clientIp(spoofed, { DEMO_MODE: "true" })).toBe("unknown");
  });

  it("uses the host-set header on Vercel, whatever the client sent or the test flag says", () => {
    const h = new Headers({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "203.0.113.9" });
    expect(clientIp(h, { VERCEL: "1", TRUST_TEST_IP_HEADER: "1" })).toBe("203.0.113.9");
    expect(clientIp(spoofed, { VERCEL: "1", TRUST_TEST_IP_HEADER: "1" })).toBe("unknown");
  });

  it("allows the test override only in demo mode", () => {
    expect(clientIp(spoofed, { TRUST_TEST_IP_HEADER: "1" })).toBe("1.2.3.4");
    expect(clientIp(spoofed, { TRUST_TEST_IP_HEADER: "1", DEMO_MODE: "false" })).toBe("unknown");
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import { signLink, verifyLink } from "@/lib/links";
import { buildIcs, escapeText, fold } from "@/lib/ics";

beforeAll(() => {
  process.env.LINK_SIGNING_SECRET = "unit-test-secret-at-least-16-chars";
});

describe("signed links", () => {
  const future = new Date(Date.now() + 3600_000);
  it("round-trips a valid token", () => {
    const t = signLink("bk_123", "booking", 2, future);
    expect(verifyLink(t, "booking")).toMatchObject({ i: "bk_123", p: "booking", v: 2 });
  });
  it("rejects tampering, the wrong purpose and expired tokens", () => {
    const t = signLink("bk_123", "booking", 1, future);
    const [payload, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ i: "bk_999", p: "booking", v: 1, e: Math.floor(future.getTime() / 1000) })).toString("base64url");
    expect(verifyLink(`${forged}.${sig}`, "booking")).toBeNull();
    expect(verifyLink(`${payload}.${sig.slice(0, -2)}xx`, "booking")).toBeNull();
    expect(verifyLink(t, "claim")).toBeNull();
    expect(verifyLink(signLink("bk_1", "booking", 1, new Date(Date.now() - 1000)), "booking")).toBeNull();
    expect(verifyLink("garbage", "booking")).toBeNull();
    expect(verifyLink(undefined, "booking")).toBeNull();
  });
});

describe(".ics", () => {
  it("escapes text and folds long lines at 75 octets", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const long = "DESCRIPTION:" + "x".repeat(200);
    const folded = fold(long);
    expect(folded.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe(long);
  });
  it("writes UTC times, the version as SEQUENCE, and CANCEL for cancellations", () => {
    const base = {
      uid: "TR-ABC123@thr",
      sequence: 3,
      start: new Date("2026-12-10T04:00:00Z"),
      end: new Date("2026-12-10T04:30:00Z"),
      summary: "GT27 test ride",
      location: "Helios Workshop, RVCE, Mysore Road, Bengaluru 560059",
      description: "Bring your licence.",
    };
    const ics = buildIcs(base, new Date("2026-12-01T00:00:00Z"));
    expect(ics).toContain("DTSTART:20261210T040000Z\r\n");
    expect(ics).toContain("SEQUENCE:3\r\n");
    expect(ics).toContain("LOCATION:Helios Workshop\\, RVCE\\, Mysore Road\\, Bengaluru 560059");
    expect(ics).toContain("METHOD:PUBLISH");
    expect(buildIcs({ ...base, status: "CANCELLED" })).toContain("METHOD:CANCEL");
  });
});

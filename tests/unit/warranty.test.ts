import { describe, expect, it } from "vitest";
import { coverFor, normaliseVin, VIN_RE } from "@/lib/warranty";

const terms = [
  { component: "BATTERY_PACK", title: "Battery pack", months: 24, kmLimit: null, hourLimit: 500 },
  { component: "OTHER", title: "Other", months: 3, kmLimit: null, hourLimit: null },
  { component: "CHASSIS", title: "Chassis", months: null, kmLimit: null, hourLimit: null },
];

describe("warranty cover", () => {
  it("computes expiry per component from the purchase date", () => {
    const c = coverFor(new Date("2026-01-15T00:00:00Z"), terms, new Date("2026-06-01T00:00:00Z"));
    expect(c[0].expires?.toISOString().slice(0, 10)).toBe("2028-01-15");
    expect(c[0].active).toBe(true);
    expect(c[0].limits).toBe("or 500 hours of use, whichever comes first");
    expect(c[1].active).toBe(false); // 3 months ended in April
    expect(c[2]).toMatchObject({ expires: null, active: false }); // no published duration → not shown as covered
  });
  it("normalises and checks VINs", () => {
    expect(normaliseVin("  thr gt27 0001 ")).toBe("THRGT270001");
    expect(VIN_RE.test("THR-GT27-0001")).toBe(true);
    expect(VIN_RE.test("abc")).toBe(false);
    expect(VIN_RE.test("<script>")).toBe(false);
  });
});

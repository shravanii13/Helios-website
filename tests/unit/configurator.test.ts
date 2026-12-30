import { describe, expect, it } from "vitest";
import { configToParams, configTotal, emiEstimate, formatRate, parseConfig } from "@/lib/configurator";

const variants = [
  {
    slug: "a",
    name: "A",
    basePricePaise: 65000000,
    priceConfirmed: true,
    liveries: [
      { slug: "yellow", name: "Yellow", pricePaise: 0, materials: { body_paint: "#F5D000" } },
      { slug: "black", name: "Black", pricePaise: 0, materials: { body_paint: "#1A1A1A" } },
    ],
    addons: [{ slug: "logger", name: "Logger", pricePaise: 1800000 }],
  },
  {
    slug: "b",
    name: "B",
    basePricePaise: 72000000,
    priceConfirmed: true,
    liveries: [
      { slug: "yellow", name: "Yellow", pricePaise: 0, materials: {} },
      { slug: "red", name: "Red", pricePaise: 1500000, materials: {} },
    ],
    addons: [
      { slug: "logger", name: "Logger", pricePaise: 1800000 },
      { slug: "seat", name: "Seat", pricePaise: 1200000 },
    ],
  },
];
const q = (s: string) => new URLSearchParams(s);

describe("parseConfig", () => {
  it("reads a shared URL", () => {
    const c = parseConfig(q("v=b&c=red&a=seat,logger&s=summary"), variants)!;
    expect(c.variant.slug).toBe("b");
    expect(c.livery!.slug).toBe("red");
    expect(c.addons.map((a) => a.slug)).toEqual(["logger", "seat"]);
    expect(c.step).toBe("summary");
  });

  it("falls back to defaults for unknown values and drops add-ons that don't fit", () => {
    const c = parseConfig(q("v=zzz&c=purple&a=seat&s=hack"), variants)!;
    expect(c.variant.slug).toBe("a");
    expect(c.livery!.slug).toBe("yellow");
    expect(c.addons).toEqual([]); // "seat" only fits B
    expect(c.step).toBe("variant");
  });

  it("round-trips through configToParams", () => {
    const c = parseConfig(q("v=b&c=red&a=seat&s=addons"), variants)!;
    expect(configToParams(c).toString()).toBe("v=b&c=red&a=seat&s=addons");
  });
});

describe("configTotal", () => {
  it("handles a variant with no published colours", () => {
    const cfg = parseConfig(q("v=a&c=red"), [{ ...variants[0], liveries: [] }])!;
    expect(cfg.livery).toBeNull();
    expect(configTotal(cfg)).toBe(65000000);
    expect(configToParams(cfg).has("c")).toBe(false);
  });
  it("adds base, livery and add-on prices", () => {
    expect(configTotal(parseConfig(q("v=b&c=red&a=seat,logger"), variants)!)).toBe(72000000 + 1500000 + 1200000 + 1800000);
  });
  it("is null for price-on-request variants", () => {
    expect(configTotal(parseConfig(q("v=a"), [{ ...variants[0], basePricePaise: null }])!)).toBeNull();
  });
});

describe("emiEstimate", () => {
  const options = [
    { slug: "full", name: "Pay in full", kind: "PAY_IN_FULL", rateMinBps: null, rateMaxBps: null, tenuresMonths: [], minDownPct: null },
    { slug: "loan", name: "Loan", kind: "LOAN", rateMinBps: 900, rateMaxBps: 1400, tenuresMonths: [12, 24, 60], minDownPct: 10 },
  ];
  it("uses the first loan option at min down payment, longest tenure, mid rate", () => {
    const e = emiEstimate(65000000, options)!;
    expect(e.option.slug).toBe("loan");
    expect(e.rateBps).toBe(1150);
    expect(e.months).toBe(60);
    expect(e.downPct).toBe(10);
    expect(e.principalPaise).toBe(58500000);
    expect(e.emiPaise).toBeGreaterThan(0);
  });
  it("returns null without a usable loan option or price", () => {
    expect(emiEstimate(65000000, [options[0]])).toBeNull();
    expect(emiEstimate(null, options)).toBeNull();
  });
});

describe("formatRate", () => {
  it("formats basis points", () => {
    expect(formatRate(1150)).toBe("11.5%");
    expect(formatRate(900)).toBe("9%");
    expect(formatRate(1125)).toBe("11.25%");
  });
});

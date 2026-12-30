import { describe, expect, it } from "vitest";
import { calculateEmi, principalAfterDownPayment } from "@/lib/finance/emi";

describe("calculateEmi", () => {
  it("matches the standard formula (₹1,00,000 at 12% for 12 months ≈ ₹8,885)", () => {
    // Exact value 8884.88 → rounded up to the next rupee.
    const r = calculateEmi({ principalPaise: 1_00_000_00, annualRateBps: 1200, months: 12 });
    expect(r.emiPaise).toBe(8885_00);
    expect(r.totalPayablePaise).toBe(8885_00 * 12);
    expect(r.totalInterestPaise).toBe(8885_00 * 12 - 1_00_000_00);
  });

  it("matches a longer loan (₹4,05,000 at 9% for 60 months ≈ ₹8,408)", () => {
    // P·r·(1+r)^n/((1+r)^n−1) with r = 0.0075, n = 60 → 8407.13…
    expect(calculateEmi({ principalPaise: 4_05_000_00, annualRateBps: 900, months: 60 }).emiPaise).toBe(8408_00);
  });

  it("handles a zero interest rate as P / n", () => {
    const r = calculateEmi({ principalPaise: 1_20_000_00, annualRateBps: 0, months: 12 });
    expect(r.emiPaise).toBe(10_000_00);
    expect(r.totalInterestPaise).toBe(0);
  });

  it("rounds P / n up to the next rupee at zero interest", () => {
    expect(calculateEmi({ principalPaise: 1_000_00, annualRateBps: 0, months: 3 }).emiPaise).toBe(334_00);
  });

  it("returns zeros for a zero principal", () => {
    expect(calculateEmi({ principalPaise: 0, annualRateBps: 1200, months: 24 })).toEqual({ emiPaise: 0, totalPayablePaise: 0, totalInterestPaise: 0 });
  });

  it("rejects nonsense input", () => {
    expect(() => calculateEmi({ principalPaise: -1, annualRateBps: 900, months: 12 })).toThrow(RangeError);
    expect(() => calculateEmi({ principalPaise: 100, annualRateBps: 900, months: 0 })).toThrow(RangeError);
    expect(() => calculateEmi({ principalPaise: 100.5, annualRateBps: 900, months: 12 })).toThrow(RangeError);
    expect(() => calculateEmi({ principalPaise: 100, annualRateBps: -5, months: 12 })).toThrow(RangeError);
  });
});

describe("principalAfterDownPayment", () => {
  it("subtracts a whole-percent down payment, rounded to whole rupees", () => {
    expect(principalAfterDownPayment(4_50_000_00, 10)).toBe(4_05_000_00);
    expect(principalAfterDownPayment(4_50_000_00, 0)).toBe(4_50_000_00);
    expect(principalAfterDownPayment(4_50_000_00, 100)).toBe(0);
  });
});

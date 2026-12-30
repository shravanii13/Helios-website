import { describe, expect, it } from "vitest";
import { defaultScenario, hasRates, minDownPaise, normalise, quote, yearlySplit } from "@/lib/finance/calculator";
import { calculateEmi } from "@/lib/finance/emi";

const loan = { slug: "bank-loan", rateMinBps: 900, rateMaxBps: 1400, tenuresMonths: [12, 24, 36, 48, 60], minDownPct: 10 };
const zero = { slug: "zero", rateMinBps: 0, rateMaxBps: 0, tenuresMonths: [6, 12], minDownPct: 0 };
const PRICE = 4_50_000_00;

describe("finance calculator", () => {
  it("knows which options have rates", () => {
    expect(hasRates(loan)).toBe(true);
    expect(hasRates({ slug: "full", rateMinBps: null, rateMaxBps: null, tenuresMonths: [], minDownPct: null })).toBe(false);
  });

  it("starts at the minimum down payment, longest tenure and middle rate", () => {
    expect(defaultScenario(PRICE, loan)).toEqual({ pricePaise: PRICE, downPaise: 45_000_00, months: 60, rateBps: 1150 });
  });

  it("keeps inputs inside the option's published limits", () => {
    const n = normalise({ pricePaise: PRICE, downPaise: 1_000_00, months: 40, rateBps: 2500 }, loan);
    expect(n.downPaise).toBe(minDownPaise(PRICE, loan)); // raised to 10%
    expect(n.months).toBe(36); // nearest published tenure
    expect(n.rateBps).toBe(1400); // capped at the top of the range
    expect(normalise({ pricePaise: PRICE, downPaise: PRICE * 2, months: 12, rateBps: 100 }, loan)).toMatchObject({ downPaise: PRICE, rateBps: 900 });
  });

  it("quotes the same EMI as the formula", () => {
    const q = quote({ pricePaise: PRICE, downPaise: 45_000_00, months: 60, rateBps: 900 }, loan);
    expect(q.principalPaise).toBe(4_05_000_00);
    expect(q.emiPaise).toBe(calculateEmi({ principalPaise: 4_05_000_00, annualRateBps: 900, months: 60 }).emiPaise);
    expect(q.emiPaise).toBe(8408_00);
    expect(q.totalPayablePaise).toBe(q.emiPaise * 60);
    expect(q.totalInterestPaise).toBe(q.totalPayablePaise - q.principalPaise);
  });

  it("handles a zero rate: no interest", () => {
    const q = quote({ pricePaise: 1_20_000_00, downPaise: 0, months: 12, rateBps: 0 }, zero);
    expect(q).toMatchObject({ emiPaise: 10_000_00, totalInterestPaise: 0, totalPayablePaise: 1_20_000_00 });
  });

  it("paying everything up front means no loan", () => {
    expect(quote({ pricePaise: PRICE, downPaise: PRICE, months: 12, rateBps: 900 }, loan)).toMatchObject({ principalPaise: 0, emiPaise: 0, totalInterestPaise: 0 });
  });

  it("splits repayments by year; principal adds up to the loan", () => {
    const q = quote({ pricePaise: PRICE, downPaise: 45_000_00, months: 36, rateBps: 1200 }, loan);
    const years = yearlySplit(q.principalPaise, q.rateBps, q.months, q.emiPaise);
    expect(years).toHaveLength(3);
    expect(years.reduce((n, y) => n + y.principalPaise, 0)).toBe(q.principalPaise);
    expect(years[0].interestPaise).toBeGreaterThan(years[2].interestPaise); // interest falls over time
    const interest = years.reduce((n, y) => n + y.interestPaise, 0);
    expect(Math.abs(interest - q.totalInterestPaise)).toBeLessThan(q.months * 100); // within rounding of the EMI
  });
});

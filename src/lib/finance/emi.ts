/**
 * EMI = P·r·(1+r)^n / ((1+r)^n − 1), r = annual rate / 12 / 100, n = months.
 * With r = 0 the EMI is simply P / n. (PROMPT.md §4.9)
 *
 * Inputs and outputs are integer paise; rates are basis points (9.5% = 950).
 * The EMI is rounded up to the next whole rupee, which is how lenders usually
 * quote it, and the totals are derived from that rounded EMI so they add up.
 */
export type EmiInput = { principalPaise: number; annualRateBps: number; months: number };
export type EmiResult = { emiPaise: number; totalPayablePaise: number; totalInterestPaise: number };

export function calculateEmi({ principalPaise, annualRateBps, months }: EmiInput): EmiResult {
  if (!Number.isInteger(principalPaise) || principalPaise < 0) throw new RangeError("principalPaise must be a non-negative integer");
  if (!Number.isInteger(months) || months < 1) throw new RangeError("months must be a positive integer");
  if (!Number.isFinite(annualRateBps) || annualRateBps < 0) throw new RangeError("annualRateBps must be ≥ 0");
  if (principalPaise === 0) return { emiPaise: 0, totalPayablePaise: 0, totalInterestPaise: 0 };

  const r = annualRateBps / 100 / 12 / 100;
  const raw = r === 0 ? principalPaise / months : (principalPaise * r * (1 + r) ** months) / ((1 + r) ** months - 1);
  const emiPaise = Math.ceil(raw / 100) * 100; // round up to whole rupees
  const totalPayablePaise = emiPaise * months;
  return { emiPaise, totalPayablePaise, totalInterestPaise: Math.max(0, totalPayablePaise - principalPaise) };
}

/** Loan principal after the down payment (whole-percent), never negative. */
export function principalAfterDownPayment(pricePaise: number, downPct: number): number {
  return Math.max(0, pricePaise - Math.round((pricePaise * downPct) / 100 / 100) * 100);
}

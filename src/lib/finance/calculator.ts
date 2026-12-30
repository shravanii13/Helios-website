/**
 * EMI calculator rules (PROMPT.md §4.9), shared by the /finance UI, the chatbot's
 * calculateEmi tool and the tests. Pure: no React, no database.
 *
 * Inputs are always pulled back inside what the finance option publishes:
 * the rate stays within its range, the tenure is one of its tenures, and the
 * down payment is at least its minimum and never more than the price.
 */
import { calculateEmi, type EmiResult } from "./emi";

export type RatedOption = { slug: string; rateMinBps: number | null; rateMaxBps: number | null; tenuresMonths: number[]; minDownPct: number | null };
export type Scenario = { pricePaise: number; downPaise: number; months: number; rateBps: number };
export type EmiQuote = Scenario & EmiResult & { principalPaise: number; minDownPaise: number };

/** Rates step in 0.05% (5 bps) on the slider. */
export const RATE_STEP_BPS = 5;
/** A sanity cap on the typed price (₹1 crore). */
export const MAX_PRICE_PAISE = 1_00_00_000_00;

export function hasRates(o: RatedOption): o is RatedOption & { rateMinBps: number; rateMaxBps: number } {
  return o.rateMinBps !== null && o.rateMaxBps !== null && o.tenuresMonths.length > 0;
}

/** Minimum down payment in paise, rounded up to whole rupees. */
export function minDownPaise(pricePaise: number, o: RatedOption) {
  return Math.ceil((pricePaise * (o.minDownPct ?? 0)) / 100 / 100) * 100;
}

/** A sensible starting point: minimum down payment, longest tenure, middle of the rate range. */
export function defaultScenario(pricePaise: number, o: RatedOption & { rateMinBps: number; rateMaxBps: number }): Scenario {
  const rateBps = Math.round((o.rateMinBps + o.rateMaxBps) / 2 / 25) * 25;
  return normalise({ pricePaise, downPaise: minDownPaise(pricePaise, o), months: Math.max(...o.tenuresMonths), rateBps }, o);
}

/** Pull every input back inside the option's published limits. */
export function normalise(s: Scenario, o: RatedOption & { rateMinBps: number; rateMaxBps: number }): Scenario {
  const pricePaise = clamp(Math.round(s.pricePaise / 100) * 100, 0, MAX_PRICE_PAISE);
  const downPaise = clamp(Math.round(s.downPaise / 100) * 100, minDownPaise(pricePaise, o), pricePaise);
  const months = o.tenuresMonths.includes(s.months) ? s.months : nearest(o.tenuresMonths, s.months);
  const rateBps = clamp(Math.round(s.rateBps / RATE_STEP_BPS) * RATE_STEP_BPS, o.rateMinBps, o.rateMaxBps);
  return { pricePaise, downPaise, months, rateBps };
}

export function quote(s: Scenario, o: RatedOption & { rateMinBps: number; rateMaxBps: number }): EmiQuote {
  const n = normalise(s, o);
  const principalPaise = n.pricePaise - n.downPaise;
  return { ...n, principalPaise, minDownPaise: minDownPaise(n.pricePaise, o), ...calculateEmi({ principalPaise, annualRateBps: n.rateBps, months: n.months }) };
}

/**
 * Principal and interest paid in each year of the loan, for the chart.
 * Uses the (rounded-up) EMI; the last instalment is trimmed so the principal
 * column adds up to exactly the loan.
 */
export function yearlySplit(principalPaise: number, rateBps: number, months: number, emiPaise: number) {
  const r = rateBps / 100 / 12 / 100;
  const years: { year: number; principalPaise: number; interestPaise: number }[] = [];
  let balance = principalPaise;
  for (let m = 0; m < months && balance > 0; m++) {
    const interest = Math.round(balance * r);
    const principal = Math.min(balance, emiPaise - interest);
    balance -= principal;
    const y = Math.floor(m / 12);
    years[y] ??= { year: y + 1, principalPaise: 0, interestPaise: 0 };
    years[y].principalPaise += principal;
    years[y].interestPaise += interest;
  }
  return years;
}

function clamp(n: number, lo: number, hi: number) {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}
function nearest(list: number[], n: number) {
  return list.reduce((best, x) => (Math.abs(x - n) < Math.abs(best - n) ? x : best), list[0]);
}

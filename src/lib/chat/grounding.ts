/**
 * A last check on AI answers, in code rather than in the prompt: every price, and
 * every figure with a unit, must appear in the data the model was given. Pure.
 */
const digits = (s: string) => s.replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966)).replace(/[೦-೯]/g, (c) => String(c.charCodeAt(0) - 0x0ce6));
const toNumber = (s: string) => Number(s.replace(/,/g, ""));
const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const LAKH = String.raw`(?:L\b|lakhs?\b|lacs?\b|लाख|ಲಕ್ಷ)`;
const CRORE = String.raw`(?:cr\b|crores?\b|करोड़|ಕೋಟಿ)`;

/** Rupee amounts, in rupees. "₹7.2 L", "7.2 lakh" and "₹7,20,000" are the same amount. */
export function amounts(text: string): number[] {
  const t = digits(text).replace(/[\u00a0\u202f\u2009]/g, " ");
  const out: number[] = [];
  const re = new RegExp(String.raw`(₹|\bRs\.?|\bINR|\brupees)?\s*(${NUM})\s*(?:(${LAKH})|(${CRORE})|(rupees|रुपये|रुपए|ರೂ))?`, "gi");
  for (const m of t.matchAll(re)) {
    if (!m[1] && !m[3] && !m[4] && !m[5]) continue;
    out.push(Math.round(toNumber(m[2]) * (m[3] ? 1e5 : m[4] ? 1e7 : 1) * 100) / 100);
  }
  return out;
}

const UNIT = String.raw`(?:%|percent|km\/?h|kmph|kph|kms?|kilomet(?:re|er)s?|kwh?|wh|nm|kgs?|kilograms?|volts?|v|ah|mm|cm|inch(?:es)?|hp|bhp|hours?|hrs?|minutes?|mins?|months?|years?|days?|weeks?)`;

/** Figures with a unit: "48 V", "55 km/h", "12 months", "9.5%". */
export function measures(text: string): string[] {
  const t = digits(text).replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[‑–]/g, "-");
  return [...t.matchAll(new RegExp(String.raw`(?<![\w.,])(${NUM})[\s-]*${UNIT}(?![a-z])`, "gi"))].map((m) => String(toNumber(m[1])));
}

/** What the answer states that the data doesn't. Empty means it is safe to show. */
export function ungrounded(answer: string, data: string): string[] {
  const money = new Set(amounts(data));
  // "₹6.5 to ₹7.8 lakh": the first figure carries no unit of its own.
  const badMoney = amounts(answer).filter((n) => !money.has(n) && !(n < 1000 && money.has(Math.round(n * 1e5))));
  const known = new Set([...digits(data).matchAll(new RegExp(NUM, "g"))].map((m) => String(toNumber(m[0]))));
  return [...badMoney.map((n) => `₹${n}`), ...measures(answer).filter((n) => !known.has(n))];
}

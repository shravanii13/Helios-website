/**
 * Money is stored as integer paise and shown in Indian grouping: ₹1,23,456.
 * Whole-rupee amounts drop the paise; anything else shows two decimals.
 */
const whole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatINR(paise: number): string {
  if (!Number.isInteger(paise)) throw new TypeError(`formatINR expects integer paise, got ${paise}`);
  return paise % 100 === 0 ? whole.format(paise / 100) : exact.format(paise / 100);
}

/**
 * Vehicle prices in lakh: 72000000 → "₹7.2 L". An amount that two decimals of a
 * lakh can't show exactly (or one under a lakh) is written out in full instead.
 */
export function formatLakh(paise: number): string {
  if (!Number.isInteger(paise) || paise < 1_00_000_00 || paise % 1_000_00 !== 0) return formatINR(paise);
  return `₹${paise / 1_00_000_00} L`;
}

/** ₹ input → paise, rounding to the nearest paisa. Accepts "1,23,456.50" or "₹ 1,23,456". */
export function parseRupeesToPaise(input: string | number): number | null {
  const s = typeof input === "number" ? String(input) : input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** GST wording for a price, only when the team has said either way. */
export function gstNote(gstIncluded: boolean | null | undefined): string | null {
  return gstIncluded === true ? "incl. GST" : gstIncluded === false ? "GST extra" : null;
}

/** A price that may not be decided yet. */
export function formatPrice(paise: number | null, lakh = false): string {
  return paise === null ? "Price TBC" : (lakh ? formatLakh : formatINR)(paise);
}

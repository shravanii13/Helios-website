/**
 * Warranty cover maths (PROMPT.md §4.6). Cover runs from the purchase date for
 * each component's number of months. Hour / km limits can't be checked online
 * (we don't know usage), so they're shown as conditions, not computed.
 */
import { addMonths } from "date-fns";

export type TermLike = { component: string; title: string; months: number | null; kmLimit: number | null; hourLimit: number | null };
export type Cover = { component: string; title: string; expires: Date | null; active: boolean; tbc: boolean; limits: string | null };

export function coverFor(purchaseDate: Date, terms: TermLike[], now = new Date()): Cover[] {
  return terms.map((t) => {
    const expires = t.months === null ? null : addMonths(purchaseDate, t.months);
    const limits = [t.hourLimit ? `${t.hourLimit} hours of use` : null, t.kmLimit ? `${t.kmLimit.toLocaleString("en-IN")} km` : null].filter(Boolean).join(" or ") || null;
    return { component: t.component, title: t.title, expires, active: expires !== null && expires.getTime() > now.getTime(), tbc: expires === null, limits: limits && `or ${limits}, whichever comes first` };
  });
}

/** A period that isn't confirmed yet doesn't block a claim: the team decides after inspection. */
export const anyActive = (c: Cover[]) => c.some((x) => x.active || x.tbc);

/** VIN / chassis number as typed: letters, digits and dashes, 5–20 characters. */
export const normaliseVin = (v: string) => v.trim().toUpperCase().replace(/\s+/g, "");
export const VIN_RE = /^[A-Z0-9-]{5,20}$/;

export const COMPONENT_LABEL: Record<string, string> = {
  BATTERY_PACK: "Battery pack",
  MOTOR: "Motor",
  CONTROLLER: "Motor controller",
  CHASSIS: "Chassis & roll cage",
  ELECTRICS: "Electrics & wiring",
  OTHER: "Other",
};

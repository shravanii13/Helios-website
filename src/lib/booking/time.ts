/**
 * Asia/Kolkata time helpers. Instants are stored in UTC; everything a person
 * sees or picks (dates, opening hours, slot labels) is in IST.
 */
import { TZDate } from "@date-fns/tz";
import { addDays, format, parseISO } from "date-fns";

export const TZ = "Asia/Kolkata";
export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** "2026-12-10" + "10:30" (IST) → the UTC instant. */
export function istInstant(dateISO: string, hhmm: string): Date {
  const [y, m, d] = dateISO.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, TZ).getTime());
}

/** The IST calendar date of an instant, as YYYY-MM-DD. */
export function istDateKey(instant: Date | number): string {
  return format(new TZDate(+instant, TZ), "yyyy-MM-dd");
}

/** Weekday of an IST calendar date. */
export function weekdayOf(dateISO: string): Weekday {
  const [y, m, d] = dateISO.split("-").map(Number);
  return WEEKDAYS[new TZDate(y, m - 1, d, 12, 0, 0, TZ).getDay()];
}

export function addDaysISO(dateISO: string, n: number): string {
  return format(addDays(parseISO(dateISO), n), "yyyy-MM-dd");
}

/** Format an instant in IST, e.g. formatIST(d, "EEE d MMM, h:mm a"). */
export function formatIST(instant: Date | number, pattern: string): string {
  return format(new TZDate(+instant, TZ), pattern);
}

/** "10:30" (IST wall-clock label) of an instant. */
export function istTimeLabel(instant: Date | number): string {
  return format(new TZDate(+instant, TZ), "HH:mm");
}

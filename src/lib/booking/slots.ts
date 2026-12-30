/**
 * Pure slot maths (no database). See DECISIONS.md #17.
 *
 * A location has opening hours per weekday, a slot length (e.g. 30 min) and a
 * minimum notice / maximum advance window. A booking of D minutes starting at S
 * covers ceil(D / slot) consecutive slot units, and must fit entirely inside
 * one opening interval. Blackout dates close the whole day (or one resource kind).
 */
import { addDaysISO, istDateKey, istInstant, weekdayOf, type Weekday } from "./time";

export type Hours = Record<Weekday, [string, string][]>;
export type Blackout = { startsOn: string; endsOn: string; resourceKind: "TEST_RIDE" | "SERVICE_BAY" | null };
export type SlotRules = {
  hours: Hours;
  slotMinutes: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  blackouts: Blackout[];
};

const MIN = 60_000;

export function unitsFor(durationMinutes: number, slotMinutes: number): number {
  return Math.max(1, Math.ceil(durationMinutes / slotMinutes));
}

/** The start instant of every slot unit a booking covers. */
export function unitStarts(start: Date, durationMinutes: number, slotMinutes: number): Date[] {
  return Array.from({ length: unitsFor(durationMinutes, slotMinutes) }, (_, i) => new Date(start.getTime() + i * slotMinutes * MIN));
}

export function isBlackedOut(dateISO: string, kind: Blackout["resourceKind"], blackouts: Blackout[]): boolean {
  return blackouts.some((b) => dateISO >= b.startsOn && dateISO <= b.endsOn && (b.resourceKind === null || b.resourceKind === kind));
}

/**
 * Every start time on an IST date where a booking of `durationMinutes` fits inside
 * opening hours, outside blackouts, and within the notice / advance window.
 * Capacity is not considered here; the engine checks seats.
 */
export function candidateStarts(
  dateISO: string,
  durationMinutes: number,
  rules: SlotRules,
  kind: NonNullable<Blackout["resourceKind"]>,
  now: Date = new Date(),
): Date[] {
  if (isBlackedOut(dateISO, kind, rules.blackouts)) return [];
  const earliest = now.getTime() + rules.minNoticeHours * 60 * MIN;
  const lastDate = addDaysISO(istDateKey(now), rules.maxAdvanceDays);
  if (dateISO > lastDate) return [];

  const span = unitsFor(durationMinutes, rules.slotMinutes) * rules.slotMinutes * MIN;
  const out: Date[] = [];
  for (const [open, close] of rules.hours[weekdayOf(dateISO)] ?? []) {
    const openAt = istInstant(dateISO, open).getTime();
    const closeAt = istInstant(dateISO, close).getTime();
    for (let t = openAt; t + span <= closeAt; t += rules.slotMinutes * MIN) {
      if (t >= earliest) out.push(new Date(t));
    }
  }
  return out;
}

/** True when `start` is exactly one of the candidate starts for its IST date. */
export function isBookableStart(start: Date, durationMinutes: number, rules: SlotRules, kind: NonNullable<Blackout["resourceKind"]>, now = new Date()): boolean {
  return candidateStarts(istDateKey(start), durationMinutes, rules, kind, now).some((c) => c.getTime() === start.getTime());
}

/** IST dates from today up to maxAdvanceDays that have at least one candidate start. */
export function bookableDates(durationMinutes: number, rules: SlotRules, kind: NonNullable<Blackout["resourceKind"]>, now = new Date()): string[] {
  const today = istDateKey(now);
  const out: string[] = [];
  for (let i = 0; i <= rules.maxAdvanceDays; i++) {
    const d = addDaysISO(today, i);
    if (candidateStarts(d, durationMinutes, rules, kind, now).length) out.push(d);
  }
  return out;
}

/**
 * Lowest seat that is free in every unit. `taken` lists (unitStart ms, seat) pairs
 * already reserved. A seat taken in ANY covered unit is unavailable: a bike stays
 * in one bay for the whole job.
 */
export function freeSeat(units: Date[], taken: { unitStart: Date; seat: number }[], capacity: number, skip: Set<number> = new Set()): number | null {
  const unitMs = new Set(units.map((u) => u.getTime()));
  const blocked = new Set(taken.filter((t) => unitMs.has(t.unitStart.getTime())).map((t) => t.seat));
  for (let s = 0; s < capacity; s++) if (!blocked.has(s) && !skip.has(s)) return s;
  return null;
}

/** Number of seats free for the whole span (for "2 left" style labels). */
export function freeSeatCount(units: Date[], taken: { unitStart: Date; seat: number }[], capacity: number): number {
  const unitMs = new Set(units.map((u) => u.getTime()));
  const blocked = new Set(taken.filter((t) => unitMs.has(t.unitStart.getTime())).map((t) => t.seat));
  let n = 0;
  for (let s = 0; s < capacity; s++) if (!blocked.has(s)) n++;
  return n;
}

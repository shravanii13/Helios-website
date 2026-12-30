import { describe, expect, it } from "vitest";
import { bookableDates, candidateStarts, freeSeat, isBookableStart, unitStarts, unitsFor, type SlotRules } from "@/lib/booking/slots";
import { istDateKey, istInstant, istTimeLabel, weekdayOf } from "@/lib/booking/time";

const rules: SlotRules = {
  hours: {
    mon: [["09:30", "17:30"]],
    tue: [["09:30", "17:30"]],
    wed: [["09:30", "17:30"]],
    thu: [["09:30", "17:30"]],
    fri: [["09:30", "17:30"]],
    sat: [["10:00", "14:00"]],
    sun: [],
  },
  slotMinutes: 30,
  minNoticeHours: 12,
  maxAdvanceDays: 30,
  blackouts: [{ startsOn: "2026-12-25", endsOn: "2026-12-25", resourceKind: null }],
};
// Monday 7 Dec 2026, 08:00 IST
const NOW = istInstant("2026-12-07", "08:00");

describe("IST time handling", () => {
  it("converts IST wall-clock times to UTC instants (+05:30)", () => {
    expect(istInstant("2026-12-10", "09:30").toISOString()).toBe("2026-12-10T04:00:00.000Z");
    expect(istInstant("2026-12-10", "00:15").toISOString()).toBe("2026-12-09T18:45:00.000Z");
  });
  it("keeps the IST calendar date across the UTC day boundary", () => {
    expect(istDateKey(new Date("2026-12-09T18:45:00Z"))).toBe("2026-12-10"); // 00:15 IST on the 10th
    expect(istDateKey(new Date("2026-12-10T18:29:00Z"))).toBe("2026-12-10"); // 23:59 IST
    expect(istDateKey(new Date("2026-12-10T18:30:00Z"))).toBe("2026-12-11"); // midnight IST
    expect(istTimeLabel(new Date("2026-12-10T04:00:00Z"))).toBe("09:30");
  });
  it("knows the weekday of an IST date", () => {
    expect(weekdayOf("2026-12-07")).toBe("mon");
    expect(weekdayOf("2026-12-13")).toBe("sun");
  });
});

describe("slot generation", () => {
  it("lists every aligned start where the whole duration fits before closing", () => {
    const starts = candidateStarts("2026-12-08", 60, rules, "SERVICE_BAY", NOW).map(istTimeLabel);
    expect(starts[0]).toBe("09:30");
    expect(starts.at(-1)).toBe("16:30"); // 16:30 + 60 min = 17:30 closing
    expect(starts).not.toContain("17:00");
    expect(starts).toHaveLength(15);
  });
  it("a 3-hour job needs 6 units and can't start after 14:30", () => {
    expect(unitsFor(180, 30)).toBe(6);
    expect(unitsFor(45, 30)).toBe(2); // rounds up
    expect(candidateStarts("2026-12-08", 180, rules, "SERVICE_BAY", NOW).map(istTimeLabel).at(-1)).toBe("14:30");
  });
  it("respects minimum notice, closed days, blackouts and the advance window", () => {
    expect(candidateStarts("2026-12-07", 30, rules, "SERVICE_BAY", NOW)).toEqual([]); // 12 h notice from 08:00 leaves nothing today
    expect(candidateStarts("2026-12-13", 30, rules, "SERVICE_BAY", NOW)).toEqual([]); // Sunday: closed
    expect(candidateStarts("2026-12-25", 30, rules, "SERVICE_BAY", NOW)).toEqual([]); // blackout
    expect(candidateStarts("2027-01-07", 30, rules, "SERVICE_BAY", NOW)).toEqual([]); // beyond 30 days
    expect(candidateStarts("2026-12-12", 30, rules, "TEST_RIDE", NOW).map(istTimeLabel)[0]).toBe("10:00"); // Saturday hours
  });
  it("a blackout for one resource kind leaves the other open", () => {
    const r = { ...rules, blackouts: [{ startsOn: "2026-12-09", endsOn: "2026-12-09", resourceKind: "TEST_RIDE" as const }] };
    expect(candidateStarts("2026-12-09", 30, r, "TEST_RIDE", NOW)).toEqual([]);
    expect(candidateStarts("2026-12-09", 30, r, "SERVICE_BAY", NOW).length).toBeGreaterThan(0);
  });
  it("only accepts exact candidate starts", () => {
    expect(isBookableStart(istInstant("2026-12-08", "10:00"), 60, rules, "SERVICE_BAY", NOW)).toBe(true);
    expect(isBookableStart(istInstant("2026-12-08", "10:10"), 60, rules, "SERVICE_BAY", NOW)).toBe(false);
  });
  it("lists bookable dates (open, not blacked out, within the window)", () => {
    const days = bookableDates(60, rules, "SERVICE_BAY", NOW);
    expect(days[0]).toBe("2026-12-08");
    expect(days).not.toContain("2026-12-13");
    expect(days).not.toContain("2026-12-25");
    expect(days.at(-1)! <= "2027-01-06").toBe(true);
  });
});

describe("seat picking", () => {
  const units = unitStarts(istInstant("2026-12-08", "10:00"), 90, 30); // 10:00, 10:30, 11:00
  it("a seat busy in any covered unit is unavailable", () => {
    const taken = [{ unitStart: istInstant("2026-12-08", "11:00"), seat: 0 }];
    expect(freeSeat(units, taken, 2)).toBe(1);
    expect(freeSeat(units, taken, 1)).toBeNull();
  });
  it("reservations outside the span don't matter", () => {
    expect(freeSeat(units, [{ unitStart: istInstant("2026-12-08", "11:30"), seat: 0 }], 1)).toBe(0);
  });
  it("skips seats already tried after a lost race", () => {
    expect(freeSeat(units, [], 2, new Set([0]))).toBe(1);
  });
});

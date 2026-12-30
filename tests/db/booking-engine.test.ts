import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBookingEngine } from "@/lib/booking/engine";
import { addDaysISO, istDateKey, istInstant } from "@/lib/booking/time";
import type { Db } from "@/lib/prisma";
import { bookingData, dropLocation, makeLocation, newClient } from "./helpers";

let db: Db;
let db2: Db;
const locations: string[] = [];
const day = addDaysISO(istDateKey(new Date()), 3); // three days ahead, so notice/advance never interfere
const at = (hhmm: string) => istInstant(day, hhmm);

beforeAll(() => {
  db = newClient();
  db2 = newClient(); // a second connection pool for real concurrency
});
afterAll(async () => {
  for (const id of locations) await dropLocation(db, id);
  await db.$disconnect();
  await db2.$disconnect();
});

async function setup(bays: number) {
  const loc = await makeLocation(db, { bays });
  locations.push(loc.id);
  return { loc, bayId: loc.resources.find((r) => r.kind === "SERVICE_BAY")!.id };
}

describe("booking engine: overlapping bookings (DECISIONS #17)", () => {
  it("a 3-hour service at 10:00 blocks an 11:00 booking on the same seat", async () => {
    const engine = createBookingEngine(db);
    const { loc, bayId } = await setup(1);

    const long = await engine.confirm({
      holdToken: null, locationId: loc.id, kind: "SERVICE_BAY", start: at("10:00"), durationMinutes: 180,
      create: async (tx, slot) => (await tx.booking.create({ data: bookingData(slot, loc.id, at("10:00"), 180) })).id,
    });
    expect(long.ok).toBe(true);
    // One reservation row per 30-minute unit: 10:00 … 12:30.
    expect(await db.slotReservation.count({ where: { resourceId: bayId, bookingId: long.ok ? long.bookingId : "" } })).toBe(6);

    const clash = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("11:00"), durationMinutes: 60 });
    expect(clash).toEqual({ ok: false, reason: "full" });

    const after = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("13:00"), durationMinutes: 60 });
    expect(after.ok).toBe(true);
  });

  it("with two bays, an overlapping booking takes the other seat, and per-unit checks still apply", async () => {
    const engine = createBookingEngine(db);
    const { loc } = await setup(2);
    const a = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("10:00"), durationMinutes: 180 }); // seat 0, 10:00–13:00
    const b = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("11:00"), durationMinutes: 60 }); // seat 1, 11:00–12:00
    expect(a.ok && a.seat).toBe(0);
    expect(b.ok && b.seat).toBe(1);
    expect(await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("11:30"), durationMinutes: 30 })).toEqual({ ok: false, reason: "full" });
    // 10:30 for 30 minutes: seat 0 is busy, seat 1 is free until 11:00.
    const c = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("10:30"), durationMinutes: 30 });
    expect(c.ok && c.seat).toBe(1);
  });
});

describe("booking engine: holds", () => {
  it("expired holds are cleared inside the same transaction as the new reservation", async () => {
    const engine = createBookingEngine(db);
    const { loc, bayId } = await setup(1);
    const stale = { resourceId: bayId, seat: 0, holdToken: "stale-hold", expiresAt: new Date(Date.now() - 60_000) };
    const seedStale = () => db.slotReservation.createMany({ data: [at("10:00"), at("10:30")].map((unitStart) => ({ ...stale, unitStart })) });

    // 1. If the transaction fails after the cleanup, the cleanup rolls back too.
    await seedStale();
    await expect(
      engine.reserve({
        resourceId: bayId, capacity: 1, units: [at("10:00"), at("10:30")],
        afterInsert: async () => { throw new Error("boom after insert"); },
      }),
    ).rejects.toThrow("boom after insert");
    expect(await db.slotReservation.count({ where: { holdToken: "stale-hold" } })).toBe(2); // still there: same transaction

    // 2. A successful reservation removes the expired hold and takes the seat.
    const r = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("10:00"), durationMinutes: 60 });
    expect(r.ok).toBe(true);
    expect(await db.slotReservation.count({ where: { holdToken: "stale-hold" } })).toBe(0);
  });

  it("a live hold blocks the seat until it expires", async () => {
    const engine = createBookingEngine(db);
    const { loc } = await setup(1);
    const now = new Date();
    const first = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("14:00"), durationMinutes: 30, now });
    expect(first.ok).toBe(true);
    expect(await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("14:00"), durationMinutes: 30, now })).toEqual({ ok: false, reason: "full" });
    const later = new Date(now.getTime() + 11 * 60_000); // hold lasts 10 minutes
    expect((await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("14:00"), durationMinutes: 30, now: later })).ok).toBe(true);
  });

  it("confirming a live hold keeps its seat; an expired hold is re-reserved if still free", async () => {
    const engine = createBookingEngine(db);
    const { loc } = await setup(1);
    const h = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("09:00"), durationMinutes: 60 });
    if (!h.ok) throw new Error("hold failed");
    const c = await engine.confirm({
      holdToken: h.holdToken, locationId: loc.id, kind: "SERVICE_BAY", start: at("09:00"), durationMinutes: 60,
      create: async (tx, slot) => (await tx.booking.create({ data: bookingData(slot, loc.id, at("09:00"), 60) })).id,
    });
    expect(c.ok).toBe(true);
    const rows = await db.slotReservation.findMany({ where: { bookingId: c.ok ? c.bookingId : "" } });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.expiresAt === null && r.holdToken === null)).toBe(true);

    // Expired hold on a free slot: confirm still succeeds through the slow path.
    const old = new Date(Date.now() - 20 * 60_000);
    const h2 = await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("15:00"), durationMinutes: 30, now: old });
    if (!h2.ok) throw new Error("hold failed");
    const c2 = await engine.confirm({
      holdToken: h2.holdToken, locationId: loc.id, kind: "SERVICE_BAY", start: at("15:00"), durationMinutes: 30,
      create: async (tx, slot) => (await tx.booking.create({ data: bookingData(slot, loc.id, at("15:00"), 30) })).id,
    });
    expect(c2.ok).toBe(true);
  });
});

describe("booking engine: concurrency", () => {
  it("two simultaneous requests for the last seat: exactly one succeeds", async () => {
    const a = createBookingEngine(db);
    const b = createBookingEngine(db2);
    const { loc } = await setup(1);
    for (const time of ["10:00", "11:00", "12:00", "13:00", "14:00"]) {
      const results = await Promise.all([
        a.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at(time), durationMinutes: 60 }),
        b.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at(time), durationMinutes: 60 }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "full" }]);
    }
  });

  it("three simultaneous requests for two seats: exactly two succeed, on different seats", async () => {
    const { loc } = await setup(2);
    const clients = [newClient(), newClient(), newClient()]; // one connection per request
    const engines = clients.map(createBookingEngine);
    const results = await Promise.all(engines.map((e) => e.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("10:00"), durationMinutes: 90 })));
    await Promise.all(clients.map((c) => c.$disconnect()));
    const won = results.filter((r): r is Extract<typeof r, { ok: true }> => r.ok);
    expect(won).toHaveLength(2);
    expect(new Set(won.map((w) => w.seat))).toEqual(new Set([0, 1]));
  });
});

describe("booking engine: validation, reschedule, cancel", () => {
  it("rejects starts that aren't real slots", async () => {
    const engine = createBookingEngine(db);
    const { loc } = await setup(1);
    const h = (time: string, mins: number) => engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at(time), durationMinutes: mins });
    expect(await h("10:15", 30)).toEqual({ ok: false, reason: "invalid" }); // not on the 30-minute grid
    expect(await h("16:30", 60)).toEqual({ ok: false, reason: "invalid" }); // runs past 17:00 closing
    expect(await h("08:30", 30)).toEqual({ ok: false, reason: "invalid" }); // before opening
    await db.blackout.create({ data: { locationId: loc.id, startsOn: new Date(`${day}T00:00:00Z`), endsOn: new Date(`${day}T00:00:00Z`), reason: "test" } });
    expect(await h("10:00", 30)).toEqual({ ok: false, reason: "invalid" }); // blackout day
  });

  it("rescheduling moves the reservation rows atomically and bumps the link version; cancelling frees the seat", async () => {
    const engine = createBookingEngine(db);
    const { loc } = await setup(1);
    const c = await engine.confirm({
      holdToken: null, locationId: loc.id, kind: "SERVICE_BAY", start: at("10:00"), durationMinutes: 60,
      create: async (tx, slot) => (await tx.booking.create({ data: bookingData(slot, loc.id, at("10:00"), 60) })).id,
    });
    if (!c.ok) throw new Error("confirm failed");
    const r = await engine.reschedule({ bookingId: c.bookingId, start: at("15:00"), durationMinutes: 60 });
    expect(r.ok).toBe(true);
    const moved = await db.booking.findUniqueOrThrow({ where: { id: c.bookingId }, include: { reservations: true } });
    expect(moved.startsAt.getTime()).toBe(at("15:00").getTime());
    expect(moved.manageVersion).toBe(2);
    expect(moved.reservations.map((x) => x.unitStart.getTime()).sort()).toEqual([at("15:00").getTime(), at("15:30").getTime()]);
    expect((await engine.hold({ locationId: loc.id, kind: "SERVICE_BAY", start: at("10:00"), durationMinutes: 60 })).ok).toBe(true); // old slot is free again

    await engine.cancel(c.bookingId);
    const gone = await db.booking.findUniqueOrThrow({ where: { id: c.bookingId }, include: { reservations: true } });
    expect(gone.status).toBe("CANCELLED");
    expect(gone.reservations).toHaveLength(0);
  });
});

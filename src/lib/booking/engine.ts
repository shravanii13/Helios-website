/**
 * Booking engine (PROMPT.md §5, DECISIONS.md #17), shared by test rides, service
 * and warranty work.
 *
 * - A booking or hold writes one SlotReservation row per slot unit it covers,
 *   all on the same seat. The unique key (resourceId, unitStart, seat) makes
 *   overlapping use of a seat impossible, even under concurrency.
 * - Every reservation runs in one transaction that first deletes expired holds on
 *   the units it needs, then picks the lowest free seat and inserts. If another
 *   request wins the race, the insert hits the unique key, the transaction rolls
 *   back, and we retry with the next seat; when none are left the slot is "full".
 *
 * The engine takes a Prisma client so tests can drive it with separate
 * connections (real concurrency); the app uses the instance in ./index.ts.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/prisma";
import { candidateStarts, freeSeat, freeSeatCount, isBookableStart, unitStarts, type SlotRules } from "./slots";
import { addDaysISO, istDateKey, istInstant, istTimeLabel } from "./time";

export type ResourceKind = "TEST_RIDE" | "SERVICE_BAY";
type Tx = Prisma.TransactionClient;

export const HOLD_MINUTES = 10;

export type ReserveFailure = { ok: false; reason: "invalid" | "full" | "not-found" };

function isUniqueViolation(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

export function createBookingEngine(db: Db) {
  async function loadContext(locationId: string, kind: ResourceKind) {
    const location = await db.location.findFirst({
      where: { id: locationId, active: true },
      include: { resources: { where: { kind, active: true } }, blackouts: true },
    });
    const resource = location?.resources[0];
    if (!location || !resource) return null;
    const rules: SlotRules = {
      hours: location.hours as SlotRules["hours"],
      slotMinutes: location.slotMinutes,
      minNoticeHours: location.minNoticeHours,
      maxAdvanceDays: location.maxAdvanceDays,
      blackouts: location.blackouts.map((b) => ({
        startsOn: b.startsOn.toISOString().slice(0, 10),
        endsOn: b.endsOn.toISOString().slice(0, 10),
        resourceKind: b.resourceKind,
      })),
    };
    return { location, resource, rules };
  }

  /** Reservations that still count: confirmed rows, and holds that haven't expired. */
  function liveRows(resourceId: string, from: Date, to: Date, now: Date) {
    return db.slotReservation.findMany({
      where: { resourceId, unitStart: { gte: from, lt: to }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      select: { unitStart: true, seat: true },
    });
  }

  /**
   * The core: claim one seat for every unit of [start, start + duration) in a single
   * transaction. Hooks let callers delete old rows (reschedule) or create the
   * booking (confirm) inside the same transaction.
   */
  async function reserve(opts: {
    resourceId: string;
    capacity: number;
    units: Date[];
    holdToken?: string | null;
    expiresAt?: Date | null;
    bookingId?: string | null;
    beforeInsert?: (tx: Tx) => Promise<void>;
    afterInsert?: (tx: Tx, seat: number) => Promise<void>;
    now?: () => Date;
  }): Promise<{ ok: true; seat: number } | ReserveFailure> {
    const tried = new Set<number>();
    for (let attempt = 0; attempt <= opts.capacity; attempt++) {
      let chosen: number | null = null;
      try {
        return await db.$transaction(
          async (tx) => {
            const now = opts.now?.() ?? new Date();
            // 1. Expired holds on these units are cleared inside this transaction,
            //    so the cleanup commits (or rolls back) together with the insert.
            await tx.slotReservation.deleteMany({ where: { resourceId: opts.resourceId, unitStart: { in: opts.units }, expiresAt: { lt: now } } });
            if (opts.beforeInsert) await opts.beforeInsert(tx);
            // 2. Pick the lowest seat free in every unit.
            const taken = await tx.slotReservation.findMany({
              where: { resourceId: opts.resourceId, unitStart: { in: opts.units } },
              select: { unitStart: true, seat: true },
            });
            chosen = freeSeat(opts.units, taken, opts.capacity, tried);
            if (chosen === null) return { ok: false as const, reason: "full" as const };
            // 3. Insert one row per unit. A concurrent winner makes this throw P2002.
            await tx.slotReservation.createMany({
              data: opts.units.map((unitStart) => ({
                resourceId: opts.resourceId,
                unitStart,
                seat: chosen!,
                holdToken: opts.holdToken ?? null,
                expiresAt: opts.expiresAt ?? null,
                bookingId: opts.bookingId ?? null,
              })),
            });
            if (opts.afterInsert) await opts.afterInsert(tx, chosen);
            return { ok: true as const, seat: chosen };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 10_000, timeout: 15_000 },
        );
      } catch (e) {
        if (isUniqueViolation(e) && chosen !== null) {
          tried.add(chosen); // someone else got this seat first: try the next one
          continue;
        }
        throw e;
      }
    }
    return { ok: false, reason: "full" };
  }

  return {
    reserve,
    loadContext,

    /** Start times on an IST date with how many seats are free for the whole span. */
    async availability({ locationId, kind, dateISO, durationMinutes, now = new Date() }: { locationId: string; kind: ResourceKind; dateISO: string; durationMinutes: number; now?: Date }) {
      const ctx = await loadContext(locationId, kind);
      if (!ctx) return null;
      const starts = candidateStarts(dateISO, durationMinutes, ctx.rules, kind, now);
      const dayStart = istInstant(dateISO, "00:00");
      const rows = await liveRows(ctx.resource.id, dayStart, istInstant(addDaysISO(dateISO, 1), "00:00"), now);
      return {
        resourceId: ctx.resource.id,
        capacity: ctx.resource.capacity,
        slotMinutes: ctx.rules.slotMinutes,
        slots: starts.map((start) => ({
          start: start.toISOString(),
          label: istTimeLabel(start),
          free: freeSeatCount(unitStarts(start, durationMinutes, ctx.rules.slotMinutes), rows, ctx.resource.capacity),
        })),
      };
    },

    /** IST dates (today … maxAdvanceDays) with at least one start that still has a free seat. */
    async bookableDays({ locationId, kind, durationMinutes, now = new Date() }: { locationId: string; kind: ResourceKind; durationMinutes: number; now?: Date }) {
      const ctx = await loadContext(locationId, kind);
      if (!ctx) return [];
      const today = istDateKey(now);
      const end = istInstant(addDaysISO(today, ctx.rules.maxAdvanceDays + 1), "00:00");
      const rows = await liveRows(ctx.resource.id, now, end, now);
      const out: string[] = [];
      for (let i = 0; i <= ctx.rules.maxAdvanceDays; i++) {
        const d = addDaysISO(today, i);
        const ok = candidateStarts(d, durationMinutes, ctx.rules, kind, now).some(
          (s) => freeSeatCount(unitStarts(s, durationMinutes, ctx.rules.slotMinutes), rows, ctx.resource.capacity) > 0,
        );
        if (ok) out.push(d);
      }
      return out;
    },

    /** Hold a slot for HOLD_MINUTES while the customer finishes the form. */
    async hold({ locationId, kind, start, durationMinutes, now = new Date() }: { locationId: string; kind: ResourceKind; start: Date; durationMinutes: number; now?: Date }) {
      const ctx = await loadContext(locationId, kind);
      if (!ctx) return { ok: false as const, reason: "not-found" as const };
      if (!isBookableStart(start, durationMinutes, ctx.rules, kind, now)) return { ok: false as const, reason: "invalid" as const };
      const holdToken = randomUUID();
      const expiresAt = new Date(now.getTime() + HOLD_MINUTES * 60_000);
      const r = await reserve({
        resourceId: ctx.resource.id,
        capacity: ctx.resource.capacity,
        units: unitStarts(start, durationMinutes, ctx.rules.slotMinutes),
        holdToken,
        expiresAt,
        now: () => now,
      });
      return r.ok ? { ok: true as const, holdToken, expiresAt, seat: r.seat, resourceId: ctx.resource.id } : r;
    },

    async release(holdToken: string) {
      await db.slotReservation.deleteMany({ where: { holdToken, bookingId: null } });
    },

    /**
     * Turn a hold into a booking. If the hold expired, try to reserve the same slot
     * again (it may still be free). `create` writes the Booking row inside the
     * same transaction and returns its id.
     */
    async confirm({
      holdToken,
      locationId,
      kind,
      start,
      durationMinutes,
      create,
      now = new Date(),
    }: {
      holdToken: string | null;
      locationId: string;
      kind: ResourceKind;
      start: Date;
      durationMinutes: number;
      create: (tx: Tx, slot: { resourceId: string; seat: number }) => Promise<string>;
      now?: Date;
    }): Promise<{ ok: true; bookingId: string } | ReserveFailure> {
      const ctx = await loadContext(locationId, kind);
      if (!ctx) return { ok: false, reason: "not-found" };
      if (!isBookableStart(start, durationMinutes, ctx.rules, kind, now)) return { ok: false, reason: "invalid" };
      const units = unitStarts(start, durationMinutes, ctx.rules.slotMinutes);

      // Fast path: a live hold covering exactly these units.
      if (holdToken) {
        const done = await db.$transaction(async (tx) => {
          const rows = await tx.slotReservation.findMany({ where: { holdToken, bookingId: null, expiresAt: { gt: now } } });
          const matches = rows.length === units.length && rows.every((r) => units.some((u) => u.getTime() === r.unitStart.getTime()));
          if (!matches) return null;
          const bookingId = await create(tx, { resourceId: ctx.resource.id, seat: rows[0].seat });
          await tx.slotReservation.updateMany({ where: { holdToken }, data: { bookingId, holdToken: null, expiresAt: null } });
          return bookingId;
        });
        if (done) return { ok: true, bookingId: done };
        await db.slotReservation.deleteMany({ where: { holdToken, bookingId: null } }); // stale / mismatched hold
      }

      // Slow path: reserve afresh and create the booking in the same transaction.
      let bookingId = "";
      const r = await reserve({
        resourceId: ctx.resource.id,
        capacity: ctx.resource.capacity,
        units,
        now: () => now,
        afterInsert: async (tx, seat) => {
          bookingId = await create(tx, { resourceId: ctx.resource.id, seat });
          await tx.slotReservation.updateMany({ where: { resourceId: ctx.resource.id, unitStart: { in: units }, seat, bookingId: null, holdToken: null }, data: { bookingId } });
        },
      });
      return r.ok ? { ok: true, bookingId } : r;
    },

    /** Move a booking: new rows and old-row removal commit together; old links die (version bump). */
    async reschedule({ bookingId, start, durationMinutes, releaseHoldToken, now = new Date() }: { bookingId: string; start: Date; durationMinutes: number; releaseHoldToken?: string | null; now?: Date }) {
      const booking = await db.booking.findUnique({ where: { id: bookingId }, include: { resource: true } });
      if (!booking || booking.status === "CANCELLED" || booking.status === "COMPLETED") return { ok: false as const, reason: "not-found" as const };
      const ctx = await loadContext(booking.locationId, booking.resource.kind);
      if (!ctx) return { ok: false as const, reason: "not-found" as const };
      if (!isBookableStart(start, durationMinutes, ctx.rules, booking.resource.kind, now)) return { ok: false as const, reason: "invalid" as const };
      const end = new Date(start.getTime() + durationMinutes * 60_000);
      return reserve({
        resourceId: ctx.resource.id,
        capacity: ctx.resource.capacity,
        units: unitStarts(start, durationMinutes, ctx.rules.slotMinutes),
        bookingId,
        now: () => now,
        beforeInsert: async (tx) => {
          await tx.slotReservation.deleteMany({ where: { bookingId } });
          // The customer's own hold on the new slot must not block the move.
          if (releaseHoldToken) await tx.slotReservation.deleteMany({ where: { holdToken: releaseHoldToken, bookingId: null } });
        },
        afterInsert: async (tx, seat) => {
          await tx.booking.update({
            where: { id: bookingId },
            data: { startsAt: start, endsAt: end, seat, resourceId: ctx.resource.id, manageVersion: { increment: 1 }, reminderSentAt: null },
          });
        },
      });
    },

    /** Cancel: free the seat and kill old links. */
    async cancel(bookingId: string) {
      return db.$transaction(async (tx) => {
        await tx.slotReservation.deleteMany({ where: { bookingId } });
        return tx.booking.update({ where: { id: bookingId }, data: { status: "CANCELLED", manageVersion: { increment: 1 } } });
      });
    },
  };
}

export type BookingEngine = ReturnType<typeof createBookingEngine>;

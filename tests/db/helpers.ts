import { randomUUID } from "node:crypto";
import { createPrisma, type Db } from "@/lib/prisma";

/** Opening hours every day 09:00–17:00, 30-minute slots, no notice period. */
export const ALL_WEEK = {
  mon: [["09:00", "17:00"]],
  tue: [["09:00", "17:00"]],
  wed: [["09:00", "17:00"]],
  thu: [["09:00", "17:00"]],
  fri: [["09:00", "17:00"]],
  sat: [["09:00", "17:00"]],
  sun: [["09:00", "17:00"]],
};

/** A throwaway location with one resource of each kind. */
export async function makeLocation(db: Db, { bays = 1, track = 1 }: { bays?: number; track?: number } = {}) {
  const slug = `test-${randomUUID().slice(0, 8)}`;
  return db.location.create({
    data: {
      slug,
      name: `Test location ${slug}`,
      address: "Test",
      hours: ALL_WEEK,
      slotMinutes: 30,
      minNoticeHours: 0,
      maxAdvanceDays: 60,
      resources: {
        create: [
          { kind: "SERVICE_BAY", name: "Bays", capacity: bays },
          { kind: "TEST_RIDE", name: "Track", capacity: track },
        ],
      },
    },
    include: { resources: true },
  });
}

export async function dropLocation(db: Db, id: string) {
  await db.booking.deleteMany({ where: { locationId: id } });
  await db.location.delete({ where: { id } }); // cascades resources, reservations, blackouts
}

/** Minimal booking row for engine tests. */
export function bookingData(slot: { resourceId: string; seat: number }, locationId: string, start: Date, minutes: number) {
  return {
    ref: `T-${randomUUID().slice(0, 8)}`,
    kind: "SERVICE" as const,
    locationId,
    resourceId: slot.resourceId,
    seat: slot.seat,
    startsAt: start,
    endsAt: new Date(start.getTime() + minutes * 60_000),
    name: "Test",
    phone: "+919876543210",
    email: "test@example.com",
    consentAt: new Date(),
    consentVersion: "test",
  };
}

/** A client with its own connection pool (default: one connection, like one serverless request). */
export const newClient = (max = 1) => createPrisma(process.env.DATABASE_URL, { max });

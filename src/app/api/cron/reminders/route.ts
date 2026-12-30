import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { emailBooking } from "@/lib/booking/service";
import { addDaysISO, istDateKey, istInstant } from "@/lib/booking/time";
import { releaseExpiredReservations } from "@/lib/shop/stock";
import { purgeOldChats } from "@/lib/chat/purge";

/**
 * GET /api/cron/reminders: called by Vercel Cron (vercel.json) with
 * `Authorization: Bearer $CRON_SECRET`.
 *
 * REMINDER_MODE=daily (default, Vercel Hobby runs crons once a day): remind every
 * booking that starts tomorrow (IST). REMINDER_MODE=hourly (Pro): bookings that
 * start 23–25 hours from now. Each booking is claimed atomically (reminderSentAt)
 * so a reminder is never sent twice. Also clears expired slot holds and returns
 * stock held by unpaid shop orders whose 30 minutes are up (a backstop: pages
 * that show stock do this too), and deletes chat transcripts older than 30 days.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || auth.length !== expected.length || !timingSafeEqual(Buffer.from(auth), Buffer.from(expected))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const now = new Date();
  const [from, to] =
    process.env.REMINDER_MODE === "hourly"
      ? [new Date(now.getTime() + 23 * 3600_000), new Date(now.getTime() + 25 * 3600_000)]
      : [istInstant(addDaysISO(istDateKey(now), 1), "00:00"), istInstant(addDaysISO(istDateKey(now), 2), "00:00")];

  const due = await db.booking.findMany({ where: { status: "BOOKED", reminderSentAt: null, startsAt: { gte: from, lt: to } }, select: { id: true } });
  let sent = 0;
  for (const { id } of due) {
    const claimed = await db.booking.updateMany({ where: { id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (claimed.count === 1) {
      await emailBooking(id, "reminder");
      sent++;
    }
  }
  const holds = await db.slotReservation.deleteMany({ where: { bookingId: null, expiresAt: { lt: new Date(now.getTime() - 3600_000) } } });
  const stockReleased = await releaseExpiredReservations(db, now);
  const chatsPurged = await purgeOldChats(now);
  return Response.json({ window: { from, to }, due: due.length, sent, expiredHoldsCleared: holds.count, unpaidOrdersReleased: stockReleased, chatsPurged });
}

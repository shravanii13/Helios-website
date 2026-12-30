import { z } from "zod";
import { daysFor, slotQuery, slotsFor } from "@/lib/booking/slot-query";

/**
 * GET /api/slots?kind&location[&services][&booking]            → { days: ["2026-12-08", …] }
 * GET /api/slots?kind&location[&services][&booking]&date=…     → { minutes, slots: [{ start, label, free }] }
 * Live availability (no caching): holds and bookings change it minute by minute.
 */
export async function GET(req: Request) {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const q = slotQuery.safeParse(params);
  if (!q.success) return Response.json({ error: "Invalid query" }, { status: 400 });
  const headers = { "Cache-Control": "no-store" };
  if (params.date) {
    if (!z.iso.date().safeParse(params.date).success) return Response.json({ error: "Invalid date" }, { status: 400 });
    const r = await slotsFor(q.data, params.date);
    return r ? Response.json(r, { headers }) : Response.json({ error: "Not found" }, { status: 404 });
  }
  return Response.json({ days: await daysFor(q.data) }, { headers });
}

import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

/**
 * POST /api/cron/revalidate with `Authorization: Bearer $CRON_SECRET`: the sheet
 * import calls this so changed catalogue pages don't wait for the hourly refresh.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || auth.length !== expected.length || !timingSafeEqual(auth, expected)) return new Response("Unauthorized", { status: 401 });
  revalidateTag("catalogue", { expire: 0 });
  return Response.json({ ok: true });
}

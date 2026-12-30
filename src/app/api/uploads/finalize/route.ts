import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { finalizeUpload } from "@/lib/storage/uploads";

const body = z.object({ ticket: z.string().max(600), name: z.string().max(300) });

/** POST /api/uploads/finalize → validates the staged file, strips EXIF, returns an upload token. */
export async function POST(req: Request) {
  const rl = await rateLimit(`upload-fin:${await clientIpHash()}`, { limit: 40, windowSeconds: 600 });
  if (!rl.ok) return Response.json({ error: "Too many uploads. Please wait a few minutes." }, { status: 429 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400 });
  const r = await finalizeUpload(parsed.data.ticket, parsed.data.name);
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  return Response.json({ token: r.token, mime: r.mime, size: r.size });
}

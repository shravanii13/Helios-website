import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { createUploadSlot } from "@/lib/storage/uploads";

const body = z.object({
  purpose: z.enum(["SERVICE_PHOTO", "INVOICE", "CLAIM_MEDIA", "RFQ_DRAWING"]),
  contentType: z.string().max(100),
  size: z.number().int().positive(),
});

/** POST /api/uploads/sign → a signed URL to PUT one file to, plus a ticket for /finalize. */
export async function POST(req: Request) {
  const rl = await rateLimit(`upload:${await clientIpHash()}`, { limit: 40, windowSeconds: 600 });
  if (!rl.ok) return Response.json({ error: "Too many uploads. Please wait a few minutes." }, { status: 429 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid upload request." }, { status: 400 });
  const slot = await createUploadSlot(parsed.data.purpose, parsed.data.contentType, parsed.data.size);
  if (!slot.ok) return Response.json({ error: slot.error }, { status: 400 });
  return Response.json({ put: slot.put, ticket: slot.ticket });
}

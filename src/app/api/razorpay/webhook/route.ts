import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { markPaid, recordPaymentFailed, recordRefundStatus } from "@/lib/shop/orders";
import { verifyWebhookSignature } from "@/lib/shop/razorpay-signatures";

/**
 * POST /api/razorpay/webhook (PROMPT.md §2: verify signatures, handle webhooks idempotently).
 *
 * 1. The X-Razorpay-Signature header must be the HMAC-SHA256 of the raw body
 *    with RAZORPAY_WEBHOOK_SECRET. Anything else is rejected with 400.
 * 2. Each delivery's x-razorpay-event-id is recorded in WebhookEvent (unique).
 *    A repeat of an event that was already processed is acknowledged and ignored.
 *    One that failed half-way (processedAt still null) is processed again;
 *    the handlers themselves are idempotent too.
 * 3. Unknown event types are acknowledged so Razorpay stops retrying them.
 */
type Payload = {
  event: string;
  payload: {
    payment?: { entity: { id: string; order_id: string; method?: string; status: string } };
    order?: { entity: { id: string } };
    refund?: { entity: { id: string; payment_id: string; status: string } };
  };
};

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"), process.env.RAZORPAY_WEBHOOK_SECRET)) {
    return Response.json({ error: "invalid signature" }, { status: 400 });
  }
  let body: Payload;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const eventId = req.headers.get("x-razorpay-event-id") ?? `${body.event}:${body.payload.payment?.entity.id ?? body.payload.refund?.entity.id ?? ""}`;

  try {
    await db.webhookEvent.create({ data: { provider: "razorpay", eventId, type: body.event } });
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    const seen = await db.webhookEvent.findUnique({ where: { eventId } });
    if (seen?.processedAt) return Response.json({ ok: true, duplicate: true });
    // Seen but never finished (e.g. a crash mid-way): fall through and process again.
  }

  const pay = body.payload.payment?.entity;
  const refund = body.payload.refund?.entity;
  switch (body.event) {
    case "payment.captured":
    case "order.paid":
      if (pay) await markPaid(pay.order_id, pay.id, "webhook", pay.method);
      break;
    case "payment.failed":
      if (pay) await recordPaymentFailed(pay.order_id, pay.id);
      break;
    case "refund.processed":
    case "refund.failed":
      if (refund) await recordRefundStatus(refund.id, body.event === "refund.processed" ? "processed" : "failed");
      break;
    default:
      break; // acknowledged, not used
  }
  await db.webhookEvent.update({ where: { eventId }, data: { processedAt: new Date() } });
  return Response.json({ ok: true });
}

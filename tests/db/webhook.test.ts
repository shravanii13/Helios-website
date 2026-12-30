import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { webhookSignature } from "@/lib/shop/razorpay-signatures";
import { db } from "@/lib/db";
import { startMockRazorpay } from "../mocks/razorpay-api.mjs";

/**
 * The Razorpay webhook, fed signed sample payloads (with the local dev secret),
 * including duplicate and concurrent deliveries, to prove it's idempotent.
 */
let POST: (req: Request) => Promise<Response>;
let mock: { url: string; close(): Promise<void>; state: { refunds: Map<string, unknown> } };
const created: { orders: string[]; products: string[] } = { orders: [], products: [] };
const SECRET = "whsec_test_" + randomUUID();

beforeAll(async () => {
  mock = await startMockRazorpay(0);
  process.env.RAZORPAY_WEBHOOK_SECRET = SECRET;
  process.env.RAZORPAY_KEY_ID = "rzp_test_dbtests";
  process.env.RAZORPAY_KEY_SECRET = "dbtests_secret";
  process.env.RAZORPAY_API_BASE = mock.url;
  delete process.env.RESEND_API_KEY; // outbox only
  ({ POST } = await import("@/app/api/razorpay/webhook/route"));
});
afterAll(async () => {
  await db.order.deleteMany({ where: { id: { in: created.orders } } });
  await db.product.deleteMany({ where: { id: { in: created.products } } });
  await mock.close();
});

async function seedOrder(opts: { status?: "PENDING_PAYMENT" | "CANCELLED"; stockReleased?: boolean } = {}) {
  const k = randomUUID().slice(0, 8).toUpperCase();
  const p = await db.product.create({ data: { sku: `W-${k}`, partNumber: `W-PN-${k}`, slug: `wh-${k.toLowerCase()}`, name: `Webhook part ${k}`, description: "t", subsystem: "BRAKES", pricePaise: 50000, stock: 0 } });
  created.products.push(p.id);
  const rzpOrderId = `order_T${k}`;
  const o = await db.order.create({
    data: {
      number: `THR-T-${k}`,
      kind: "SHOP",
      status: opts.status ?? "PENDING_PAYMENT",
      fulfilment: "PICKUP",
      name: "Webhook Test",
      email: `wh-${k.toLowerCase()}@example.com`,
      phone: "+919876543210",
      subtotalPaise: 50000,
      totalPaise: 50000,
      consentAt: new Date(),
      stockReservedUntil: new Date(Date.now() + 600_000),
      stockReleasedAt: opts.stockReleased ? new Date() : null,
      cancelledAt: opts.status === "CANCELLED" ? new Date() : null,
      items: { create: [{ productId: p.id, sku: p.sku, partNumber: p.partNumber, name: p.name, unitPricePaise: 50000, qty: 1, preorder: false }] },
      payments: { create: [{ razorpayOrderId: rzpOrderId, amountPaise: 50000 }] },
    },
  });
  created.orders.push(o.id);
  return { order: o, rzpOrderId, productId: p.id };
}

function delivery(event: string, entity: Record<string, unknown>, eventId = `evt_${randomUUID()}`, secret = SECRET) {
  const key = event.startsWith("refund") ? "refund" : "payment";
  const body = JSON.stringify({ entity: "event", event, payload: { [key]: { entity } } });
  return () =>
    new Request("http://localhost/api/razorpay/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-razorpay-signature": webhookSignature(body, secret), "x-razorpay-event-id": eventId },
      body,
    });
}
const paidEmails = (orderId: string) => db.emailLog.count({ where: { relatedType: "Order", relatedId: orderId, template: "order.paid" } });

describe("Razorpay webhook", () => {
  it("rejects a bad signature and changes nothing", async () => {
    const { order, rzpOrderId } = await seedOrder();
    const res = await POST(delivery("payment.captured", { id: "pay_X", order_id: rzpOrderId, status: "captured" }, undefined, "wrong-secret")());
    expect(res.status).toBe(400);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING_PAYMENT");
  });

  it("payment.captured marks the order paid once; a redelivery of the same event is ignored", async () => {
    const { order, rzpOrderId } = await seedOrder();
    const send = delivery("payment.captured", { id: `pay_${order.id}`, order_id: rzpOrderId, status: "captured", method: "upi" });
    const first = await (await POST(send())).json();
    expect(first).toEqual({ ok: true });
    const again = await (await POST(send())).json(); // same event id
    expect(again).toEqual({ ok: true, duplicate: true });

    const o = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { payments: true, events: true } });
    expect(o.status).toBe("PLACED");
    expect(o.paidAt).not.toBeNull();
    expect(o.payments[0]).toMatchObject({ status: "CAPTURED", razorpayPaymentId: `pay_${order.id}`, method: "upi" });
    expect(o.events.filter((e) => e.status === "PLACED")).toHaveLength(1);
    expect(await paidEmails(order.id)).toBe(1);
    const mail = await db.emailLog.findFirstOrThrow({ where: { relatedId: order.id, template: "order.paid" } });
    expect(mail.attachments).toEqual([expect.objectContaining({ contentType: "application/pdf" })]); // invoice attached
  });

  it("a different event for the same payment (order.paid after payment.captured) changes nothing more", async () => {
    const { order, rzpOrderId } = await seedOrder();
    await POST(delivery("payment.captured", { id: `pay_${order.id}`, order_id: rzpOrderId, status: "captured" })());
    await POST(delivery("order.paid", { id: `pay_${order.id}`, order_id: rzpOrderId, status: "captured" })());
    expect(await paidEmails(order.id)).toBe(1);
  });

  it("concurrent duplicate deliveries: exactly one takes effect", async () => {
    const { order, rzpOrderId } = await seedOrder();
    const send = delivery("payment.captured", { id: `pay_${order.id}`, order_id: rzpOrderId, status: "captured" });
    const results = await Promise.all([POST(send()), POST(send()), POST(send()), POST(delivery("order.paid", { id: `pay_${order.id}`, order_id: rzpOrderId, status: "captured" })())]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await paidEmails(order.id)).toBe(1);
    expect((await db.orderEvent.count({ where: { orderId: order.id, status: "PLACED" } }))).toBe(1);
  });

  it("a payment for an order that was already cancelled is refunded automatically (Razorpay test refund)", async () => {
    const { order, rzpOrderId } = await seedOrder({ status: "CANCELLED", stockReleased: true });
    await POST(delivery("payment.captured", { id: `pay_${order.id}`, order_id: rzpOrderId, status: "captured" })());
    const o = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { refunds: true, payments: true } });
    expect(o.status).toBe("CANCELLED");
    expect(o.refunds).toHaveLength(1);
    expect(o.refunds[0]).toMatchObject({ amountPaise: 50000, status: "PROCESSED" });
    expect(o.payments[0].status).toBe("REFUNDED");
    expect(await db.emailLog.count({ where: { relatedId: order.id, template: "order.cancelled" } })).toBe(1);
  });

  it("refund.processed and payment.failed update their records", async () => {
    const { order, rzpOrderId } = await seedOrder();
    await POST(delivery("payment.failed", { id: `pay_fail_${order.id}`, order_id: rzpOrderId, status: "failed" })());
    expect((await db.payment.findUniqueOrThrow({ where: { razorpayOrderId: rzpOrderId } })).status).toBe("FAILED");
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING_PAYMENT"); // can still retry

    const pay = await db.payment.findUniqueOrThrow({ where: { razorpayOrderId: rzpOrderId } });
    const r = await db.refund.create({ data: { orderId: order.id, paymentId: pay.id, razorpayRefundId: `rfnd_${order.id}`, amountPaise: 100, reason: "t" } });
    await POST(delivery("refund.processed", { id: r.razorpayRefundId, payment_id: "pay_x", status: "processed" })());
    expect((await db.refund.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("PROCESSED");
  });
});

import "server-only";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { orderCancelled, orderPaid, orderReadyToPay, orderRefunded, orderStatusChanged, preorderReceived, type OrderForEmail } from "@/lib/email/order-templates";
import { staffNotice } from "@/lib/email/templates";
import { signLink, siteUrl, verifyLink } from "@/lib/links";
import { makeRef } from "@/lib/booking/service";
import { formatINR } from "@/lib/money";
import { invoicePdf } from "@/lib/pdf/invoice";
import { classify, split, type Line } from "./pricing";
import { createRazorpayOrder, razorpayKeys, refundPayment } from "./razorpay";
import { verifyPaymentSignature } from "./razorpay-signatures";
import { deliveryQuote, noDeliveryMessage } from "./shipping";
import { OutOfStockError, releaseExpiredReservations, reserveStock, restoreStock } from "./stock";

/** How long checkout holds in-stock items while the customer pays. */
export const RESERVATION_MINUTES = 30;
const CANCELLABLE = ["PENDING_PAYMENT", "PLACED", "CONFIRMED", "PROCURING", "IN_PRODUCTION", "READY_FOR_PICKUP"] as const;

export const orderNumber = () => {
  const d = new Date();
  return makeRef(`THR-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
};

export function orderUrl(o: { id: string; accessVersion: number }) {
  return siteUrl(`/order/${signLink(o.id, "order", o.accessVersion, new Date(Date.now() + 365 * 86_400_000))}`);
}
export const orderPath = (o: { id: string; accessVersion: number }) => new URL(orderUrl(o)).pathname;

export async function orderFromToken(token: string) {
  const p = verifyLink(decodeURIComponent(token), "order");
  if (!p) return null;
  const o = await db.order.findUnique({
    where: { id: p.i },
    include: { items: true, events: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "desc" } }, refunds: true, quote: { select: { ref: true } } },
  });
  return o && o.accessVersion === p.v ? o : null;
}

// ── Emails ───────────────────────────────────────────────────────────────────

async function loadForEmail(orderId: string) {
  return db.order.findUnique({ where: { id: orderId }, include: { items: true } });
}
function toEmail(o: NonNullable<Awaited<ReturnType<typeof loadForEmail>>>): OrderForEmail {
  return { ...o, items: o.items.map((i) => ({ name: i.name, partNumber: i.partNumber, qty: i.qty, unitPricePaise: i.unitPricePaise, preorder: i.preorder, leadTimeDays: i.leadTimeDays })) };
}
const addressOf = (o: { addressLine1: string | null; addressLine2: string | null; city: string | null; state: string | null; pincode: string | null }) =>
  [o.addressLine1, o.addressLine2, o.city, o.state, o.pincode].filter(Boolean).join(", ") || null;

export async function invoiceFor(orderId: string) {
  const o = await loadForEmail(orderId);
  if (!o) return null;
  return invoicePdf({ ...o, address: addressOf(o), items: o.items });
}

async function emailPaid(orderId: string) {
  const o = await loadForEmail(orderId);
  if (!o) return;
  const pdf = await invoicePdf({ ...o, address: addressOf(o), items: o.items });
  const t = orderPaid(toEmail(o), orderUrl(o), { filename: `Invoice-${o.number}.pdf`, contentType: "application/pdf", content: pdf });
  await sendEmail({ template: "order.paid", to: o.email, related: { type: "Order", id: o.id }, ...t });
  await sendEmail({ template: "staff.order.paid", to: site.email, related: { type: "Order", id: o.id }, ...staffNotice(`Paid order ${o.number}`, [["Customer", o.name], ["Total", formatINR(o.totalPaise)], ["Fulfilment", o.fulfilment.toLowerCase()]]) });
}

// ── Checkout ─────────────────────────────────────────────────────────────────

export type CheckoutInput = {
  name: string;
  email: string;
  phone: string;
  fulfilment: "PICKUP" | "DELIVERY";
  address?: { line1: string; line2?: string; city: string; state: string; pincode: string };
  consentVersion: string;
  kind?: "SHOP" | "QUOTE";
  quoteId?: string;
};

export type CheckoutResult =
  | { ok: true; payNow: { orderId: string; path: string } | null; onConfirm: { orderId: string; path: string } | null }
  | { ok: false; error: string; problems?: { name: string; reason: string; available: number }[] };

/**
 * Turn cart lines into orders. Prices, stock and delivery are recomputed here
 * from the database. In-stock items are taken off stock inside the same
 * transaction that creates the order, so two buyers can't both get the last unit.
 */
export async function checkout(lines: { productId: string; qty: number }[], input: CheckoutInput): Promise<CheckoutResult> {
  await releaseExpiredReservations(db);
  const products = await db.product.findMany({ where: { id: { in: lines.map((l) => l.productId) } } });
  const byId = new Map(products.map((p) => [p.id, p]));
  const cart: Line[] = lines.filter((l) => byId.has(l.productId)).map((l) => ({ product: byId.get(l.productId)!, qty: l.qty }));
  if (!cart.length) return { ok: false, error: "Your cart is empty." };

  const { priced, problems } = classify(cart);
  if (problems.length) {
    return {
      ok: false,
      error: "Some items in your cart can't be ordered right now.",
      problems: problems.map((p) => ({ name: p.name, reason: p.reason === "only-n-left" ? `Only ${p.available} left` : p.reason === "out-of-stock" ? "Out of stock" : "No longer available", available: p.available })),
    };
  }
  const s = split(priced);

  const quoteFor = (lead: number) => (input.fulfilment === "DELIVERY" ? deliveryQuote(input.address?.pincode ?? "", lead) : null);
  if (input.fulfilment === "DELIVERY" && !quoteFor(0)) return { ok: false, error: noDeliveryMessage() };

  const base = {
    fulfilment: input.fulfilment,
    name: input.name,
    email: input.email,
    phone: input.phone,
    addressLine1: input.address?.line1,
    addressLine2: input.address?.line2 || null,
    city: input.address?.city,
    state: input.address?.state,
    pincode: input.address?.pincode,
    consentAt: new Date(),
    consentVersion: input.consentVersion,
  };
  const itemsOf = (ls: typeof priced) =>
    ls.map((l) => ({ productId: l.product.id, sku: l.product.sku, partNumber: l.product.partNumber, name: l.product.name, unitPricePaise: l.product.pricePaise, qty: l.qty, preorder: l.mode !== "stock", leadTimeDays: l.mode === "stock" ? null : l.product.leadTimeDays }));

  try {
    const created = await db.$transaction(async (tx) => {
      await reserveStock(tx, s.payNow.filter((l) => l.mode === "stock").map((l) => ({ productId: l.product.id, qty: l.qty })));
      let payNow = null;
      let onConfirm = null;
      if (s.payNow.length) {
        const q = quoteFor(s.payNowLeadDays);
        const ship = q?.feePaise ?? 0;
        payNow = await tx.order.create({
          data: {
            ...base,
            number: orderNumber(),
            kind: s.payNow.some((l) => l.mode === "pay-now") ? "PARTS" : "SHOP",
            status: "PENDING_PAYMENT",
            subtotalPaise: s.payNowSubtotal,
            shippingPaise: ship,
            totalPaise: s.payNowSubtotal + ship,
            deliveryEstimate: q?.label ?? null,
            stockReservedUntil: new Date(Date.now() + RESERVATION_MINUTES * 60_000),
            items: { create: itemsOf(s.payNow) },
            events: { create: { status: "PENDING_PAYMENT" } },
          },
        });
      }
      if (s.onConfirm.length) {
        const q = quoteFor(s.onConfirmLeadDays);
        const ship = q?.feePaise ?? 0;
        onConfirm = await tx.order.create({
          data: {
            ...base,
            number: orderNumber(),
            kind: "PARTS",
            status: "PLACED",
            payOnConfirm: true,
            subtotalPaise: s.onConfirmSubtotal,
            shippingPaise: ship,
            totalPaise: s.onConfirmSubtotal + ship,
            deliveryEstimate: q?.label ?? null,
            items: { create: itemsOf(s.onConfirm) },
            events: { create: { status: "PLACED", note: "Pre-order: we'll confirm availability before you pay." } },
          },
        });
      }
      return { payNow, onConfirm };
    });

    if (created.onConfirm) {
      const o = (await loadForEmail(created.onConfirm.id))!;
      await sendEmail({ template: "order.preorder", to: o.email, related: { type: "Order", id: o.id }, ...preorderReceived(toEmail(o), orderUrl(o)) });
      await sendEmail({ template: "staff.order.preorder", to: site.email, related: { type: "Order", id: o.id }, ...staffNotice(`Pre-order to confirm: ${o.number}`, [["Customer", o.name], ["Items", o.items.map((i) => `${i.qty} × ${i.partNumber}`).join(", ")]]) });
    }
    return {
      ok: true,
      payNow: created.payNow && { orderId: created.payNow.id, path: orderPath(created.payNow) },
      onConfirm: created.onConfirm && { orderId: created.onConfirm.id, path: orderPath(created.onConfirm) },
    };
  } catch (e) {
    if (e instanceof OutOfStockError) {
      const p = byId.get(e.productId);
      return { ok: false, error: `Sorry, ${p?.name ?? "an item"} just sold out. Please update your cart.`, problems: p ? [{ name: p.name, reason: "Just sold out", available: 0 }] : undefined };
    }
    throw e;
  }
}

// ── Payment ──────────────────────────────────────────────────────────────────

export type PaymentStart =
  | { ok: true; checkout: { key: string; orderId: string; amount: number; currency: "INR"; name: string; description: string; prefill: { name: string; email: string; contact: string }; timeoutSeconds: number | null } }
  | { ok: false; error: string };

/** Open (or reuse) a Razorpay order for an order the customer may pay now. */
export async function startPayment(orderId: string): Promise<PaymentStart> {
  await releaseExpiredReservations(db);
  const o = await db.order.findUnique({ where: { id: orderId }, include: { payments: { where: { status: "CREATED" }, orderBy: { createdAt: "desc" }, take: 1 } } });
  if (!o) return { ok: false, error: "Order not found." };
  const payable = (o.status === "PENDING_PAYMENT" && !o.payOnConfirm) || (o.payOnConfirm && o.status === "CONFIRMED" && !o.paidAt);
  if (!payable) return { ok: false, error: o.status === "CANCELLED" ? "This order was cancelled (payment wasn't completed in time). Please order again." : "This order doesn't need a payment." };

  let keys;
  try {
    keys = razorpayKeys();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  let rzpOrderId = o.payments[0]?.razorpayOrderId;
  if (!rzpOrderId || o.payments[0].amountPaise !== o.totalPaise) {
    const r = await createRazorpayOrder(o.totalPaise, o.number, { order: o.number, kind: o.kind });
    await db.payment.create({ data: { orderId: o.id, razorpayOrderId: r.id, amountPaise: o.totalPaise } });
    rzpOrderId = r.id;
  }
  const secondsLeft = o.stockReservedUntil ? Math.max(60, Math.floor((o.stockReservedUntil.getTime() - Date.now()) / 1000)) : null;
  return {
    ok: true,
    checkout: {
      key: keys.id,
      orderId: rzpOrderId,
      amount: o.totalPaise,
      currency: "INR",
      name: "Team Helios Racing",
      description: `Order ${o.number}`,
      prefill: { name: o.name, email: o.email, contact: o.phone },
      timeoutSeconds: secondsLeft,
    },
  };
}

/** Called from the browser after Razorpay Checkout succeeds. The signature is checked here, on the server. */
export async function confirmPayment(p: { razorpayOrderId: string; paymentId: string; signature: string }) {
  const { secret } = razorpayKeys();
  if (!verifyPaymentSignature({ orderId: p.razorpayOrderId, paymentId: p.paymentId, signature: p.signature }, secret)) {
    return { ok: false as const, error: "We couldn't verify that payment. If money left your account, contact us with your order number." };
  }
  return markPaid(p.razorpayOrderId, p.paymentId, "checkout");
}

/**
 * Record a successful payment. Idempotent: the browser callback and the
 * webhook can both arrive, in any order, any number of times; only the first
 * changes anything or sends email. If the order was cancelled meanwhile (the
 * reservation expired, or the customer cancelled), the payment is refunded at once.
 */
export async function markPaid(razorpayOrderId: string, paymentId: string, source: "checkout" | "webhook", method?: string) {
  const result = await db.$transaction(async (tx) => {
    const pay = await tx.payment.findUnique({ where: { razorpayOrderId }, include: { order: { include: { items: true } } } });
    if (!pay) return { kind: "unknown" as const };
    if (pay.status === "CAPTURED" || pay.status === "REFUNDED" || pay.status === "PARTIALLY_REFUNDED") return { kind: "already" as const, orderId: pay.orderId };
    const claimed = await tx.payment.updateMany({ where: { id: pay.id, status: { in: ["CREATED", "AUTHORIZED", "FAILED"] } }, data: { status: "CAPTURED", razorpayPaymentId: paymentId, method: method ?? null } });
    if (claimed.count !== 1) return { kind: "already" as const, orderId: pay.orderId };
    const o = pay.order;

    if (o.status === "CANCELLED") return { kind: "refund" as const, orderId: o.id, amount: pay.amountPaise, reason: "This order had already been cancelled when the payment arrived." };
    if (o.stockReleasedAt && !o.payOnConfirm) {
      // Reservation lapsed but the money came: try to take the stock again.
      try {
        await reserveStock(tx, o.items.filter((i) => !i.preorder && i.productId).map((i) => ({ productId: i.productId!, qty: i.qty })));
      } catch (e) {
        if (e instanceof OutOfStockError) {
          await tx.order.update({ where: { id: o.id }, data: { status: "CANCELLED", cancelledAt: new Date(), events: { create: { status: "CANCELLED", note: "Paid after the reservation ran out and the stock had gone." } } } });
          return { kind: "refund" as const, orderId: o.id, amount: pay.amountPaise, reason: "The payment arrived after the item had sold out." };
        }
        throw e;
      }
    }
    const nextStatus = o.payOnConfirm ? o.status : "PLACED";
    await tx.order.update({
      where: { id: o.id },
      data: {
        status: nextStatus,
        paidAt: new Date(),
        stockReservedUntil: null,
        stockReleasedAt: null,
        events: { create: { status: nextStatus, note: `Payment received (${source})` } },
      },
    });
    if (o.quoteId) await tx.quoteRequest.update({ where: { id: o.quoteId }, data: { status: "PAID" } });
    return { kind: "paid" as const, orderId: o.id };
  });

  if (result.kind === "unknown") return { ok: false as const, error: "Unknown payment." };
  if (result.kind === "refund") {
    await refundOrder(result.orderId, result.amount, result.reason);
    return { ok: true as const, orderId: result.orderId, refunded: true };
  }
  if (result.kind === "paid") await emailPaid(result.orderId);
  return { ok: true as const, orderId: result.orderId, refunded: false };
}

/** Set the payment's status from the refunds Razorpay has finished. */
async function settlePayment(paymentId: string) {
  const [pay, done] = await Promise.all([
    db.payment.findUniqueOrThrow({ where: { id: paymentId } }),
    db.refund.aggregate({ where: { paymentId, status: "PROCESSED" }, _sum: { amountPaise: true } }),
  ]);
  const sum = done._sum.amountPaise ?? 0;
  if (sum > 0) await db.payment.update({ where: { id: paymentId }, data: { status: sum >= pay.amountPaise ? "REFUNDED" : "PARTIALLY_REFUNDED" } });
}

/**
 * Refund through Razorpay, never more than what's left of the captured payment
 * (amountPaise null = all of it). The Refund row is written under a row lock
 * before Razorpay is called, so two clicks or a retry can't refund twice.
 */
export async function refundOrder(orderId: string, amountPaise: number | null, reason: string, opts: { actorId?: string | null; notice?: "cancelled" | "refunded" } = {}) {
  const reserved = await db.$transaction(async (tx) => {
    const [pay] = await tx.$queryRaw<{ id: string; razorpayPaymentId: string; amountPaise: number }[]>`
      SELECT id, "razorpayPaymentId", "amountPaise" FROM "Payment"
      WHERE "orderId" = ${orderId} AND status IN ('CAPTURED', 'PARTIALLY_REFUNDED') AND "razorpayPaymentId" IS NOT NULL
      ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`;
    if (!pay) return null;
    const used = await tx.refund.aggregate({ where: { paymentId: pay.id, status: { in: ["PENDING", "PROCESSED"] } }, _sum: { amountPaise: true } });
    const left = pay.amountPaise - (used._sum.amountPaise ?? 0);
    const amount = amountPaise ?? left;
    if (amount <= 0 || amount > left) return null;
    const row = await tx.refund.create({ data: { orderId, paymentId: pay.id, amountPaise: amount, reason, actorId: opts.actorId ?? null } });
    return { pay, row };
  });
  if (!reserved) return null;
  const { pay, row } = reserved;

  let r;
  try {
    r = await refundPayment(pay.razorpayPaymentId, row.amountPaise, { order: orderId, reason: reason.slice(0, 200) });
  } catch (e) {
    await db.refund.update({ where: { id: row.id }, data: { status: "FAILED" } });
    throw e;
  }
  const refund = await db.refund.update({
    where: { id: row.id },
    data: { razorpayRefundId: r.id, status: r.status === "processed" ? "PROCESSED" : r.status === "failed" ? "FAILED" : "PENDING" },
  });
  await settlePayment(pay.id);
  const o = (await loadForEmail(orderId))!;
  const t = opts.notice === "refunded" ? orderRefunded(toEmail(o), row.amountPaise, reason) : orderCancelled(toEmail(o), row.amountPaise, reason);
  await sendEmail({ template: `order.${opts.notice ?? "cancelled"}`, to: o.email, related: { type: "Order", id: o.id }, ...t });
  return refund;
}

// ── Cancellation & staff updates ─────────────────────────────────────────────

/** Cancel before shipping (customer or staff). Restores stock and refunds through Razorpay if paid. */
export async function cancelOrder(orderId: string, reason: string, actorId: string | null = null) {
  const done = await db.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!o || !(CANCELLABLE as readonly string[]).includes(o.status)) return null;
    const claimed = await tx.order.updateMany({ where: { id: orderId, status: o.status }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    if (claimed.count !== 1) return null;
    if (!o.stockReleasedAt) {
      await restoreStock(tx, o.items.filter((i) => !i.preorder && i.productId).map((i) => ({ productId: i.productId!, qty: i.qty })));
      await tx.order.update({ where: { id: orderId }, data: { stockReleasedAt: new Date() } });
    }
    await tx.orderEvent.create({ data: { orderId, status: "CANCELLED", note: reason, actorId } });
    return o;
  });
  if (!done) return { ok: false as const, error: "This order can no longer be cancelled online. Please contact us." };
  const paid = await db.payment.findFirst({ where: { orderId, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] } } });
  if (paid) {
    await refundOrder(orderId, null, reason, { actorId });
  } else {
    const o = (await loadForEmail(orderId))!;
    await sendEmail({ template: "order.cancelled", to: o.email, related: { type: "Order", id: o.id }, ...orderCancelled(toEmail(o), null, reason) });
  }
  return { ok: true as const };
}

/** Staff: move an order along its timeline (admin UI in Phase 7). Each step emails the customer. */
export async function advanceOrderStatus(
  orderId: string,
  status: "CONFIRMED" | "PROCURING" | "IN_PRODUCTION" | "SHIPPED" | "READY_FOR_PICKUP" | "DELIVERED",
  opts: { courier?: string; trackingUrl?: string; note?: string; actorId?: string | null } = {},
) {
  const o = await db.order.update({
    where: { id: orderId },
    data: {
      status,
      courier: opts.courier ?? undefined,
      trackingUrl: opts.trackingUrl ?? undefined,
      events: { create: { status, note: opts.note, courier: opts.courier, trackingUrl: opts.trackingUrl, actorId: opts.actorId ?? null } },
    },
    include: { items: true },
  });
  const t = o.payOnConfirm && status === "CONFIRMED" && !o.paidAt ? orderReadyToPay(toEmail(o), orderUrl(o)) : orderStatusChanged(toEmail(o), orderUrl(o));
  await sendEmail({ template: `order.${status.toLowerCase()}`, to: o.email, related: { type: "Order", id: o.id }, ...t });
  return o;
}

/** Webhook: a refund finished (or failed) at Razorpay. */
export async function recordRefundStatus(razorpayRefundId: string, status: "processed" | "failed") {
  const r = await db.refund.findUnique({ where: { razorpayRefundId } });
  if (!r) return false;
  const next = status === "processed" ? "PROCESSED" : "FAILED";
  if (r.status === next) return true;
  await db.refund.update({ where: { id: r.id }, data: { status: next } });
  if (next === "PROCESSED") await settlePayment(r.paymentId);
  else await sendEmail({ template: "staff.refund.failed", to: site.email, related: { type: "Order", id: r.orderId }, ...staffNotice("Refund FAILED: action needed", [["Refund", razorpayRefundId], ["Amount", formatINR(r.amountPaise)]]) });
  return true;
}

export async function recordPaymentFailed(razorpayOrderId: string, paymentId: string) {
  await db.payment.updateMany({ where: { razorpayOrderId, status: "CREATED" }, data: { status: "FAILED", razorpayPaymentId: paymentId } });
}

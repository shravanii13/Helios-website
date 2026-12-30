"use server";

import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { cartId } from "@/lib/shop/cart";
import { checkout, confirmPayment, startPayment, type PaymentStart } from "@/lib/shop/orders";
import { pincodeField } from "@/lib/shop/shipping";
import { RazorpayNotConfigured } from "@/lib/shop/razorpay";
import { verifyLink } from "@/lib/links";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { consentField, emailField, fieldErrors, honeypotField, nameField, phoneField } from "@/lib/validation";

export type CheckoutState =
  | { status: "idle" }
  | { status: "error"; message: string; errors?: Record<string, string>; problems?: { name: string; reason: string }[] }
  | { status: "ok"; payNow: { orderToken: string; path: string } | null; onConfirmPath: string | null };

const schema = z
  .object({
    name: nameField,
    phone: phoneField,
    email: emailField,
    fulfilment: z.enum(["PICKUP", "DELIVERY"], { error: "Choose pickup or delivery." }),
    line1: z.string().trim().max(120).optional().default(""),
    line2: z.string().trim().max(120).optional().default(""),
    city: z.string().trim().max(60).optional().default(""),
    state: z.string().trim().max(60).optional().default(""),
    pincode: z.string().trim().optional().default(""),
    consent: consentField,
    website: honeypotField,
  })
  .superRefine((d, ctx) => {
    if (d.fulfilment !== "DELIVERY") return;
    if (d.line1.length < 3) ctx.addIssue({ code: "custom", path: ["line1"], message: "Enter the street address." });
    if (d.city.length < 2) ctx.addIssue({ code: "custom", path: ["city"], message: "Enter the city." });
    if (d.state.length < 2) ctx.addIssue({ code: "custom", path: ["state"], message: "Enter the state." });
    if (!pincodeField.safeParse(d.pincode).success) ctx.addIssue({ code: "custom", path: ["pincode"], message: "Enter a 6-digit Indian pincode." });
  });

/**
 * Place the order(s) from this browser's cart. Everything about price, stock and
 * delivery is recomputed on the server; the cart is emptied once orders exist.
 */
export async function placeOrder(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    if (errors.website) return { status: "error", message: "Something went wrong. Please try again." };
    return { status: "error", message: "Please check the highlighted fields.", errors };
  }
  const rl = await rateLimit(`checkout:${await clientIpHash()}`, { limit: 10, windowSeconds: 600 });
  if (!rl.ok) return { status: "error", message: `Too many attempts. Please wait a few minutes or email ${site.email}.` };
  const id = await cartId();
  const cart = id ? await db.cart.findUnique({ where: { id }, include: { items: true } }) : null;
  if (!cart?.items.length) return { status: "error", message: "Your cart is empty." };

  const d = parsed.data;
  const r = await checkout(
    cart.items.map((i) => ({ productId: i.productId, qty: i.qty })),
    {
      name: d.name,
      email: d.email,
      phone: d.phone,
      fulfilment: d.fulfilment,
      address: d.fulfilment === "DELIVERY" ? { line1: d.line1, line2: d.line2, city: d.city, state: d.state, pincode: d.pincode } : undefined,
      consentVersion: site.privacyVersion,
    },
  );
  if (!r.ok) return { status: "error", message: r.error, problems: r.problems };
  await db.cartItem.deleteMany({ where: { cartId: cart.id } });
  return {
    status: "ok",
    payNow: r.payNow && { orderToken: r.payNow.path.split("/").pop()!, path: r.payNow.path },
    onConfirmPath: r.onConfirm?.path ?? null,
  };
}

/** Razorpay Checkout options for an order the visitor holds a link to. */
export async function beginPayment(orderToken: string): Promise<PaymentStart> {
  const p = verifyLink(orderToken, "order");
  if (!p) return { ok: false, error: "This order link has expired." };
  try {
    return await startPayment(p.i);
  } catch (e) {
    if (e instanceof RazorpayNotConfigured) return { ok: false, error: e.message };
    console.error("beginPayment failed", e);
    return { ok: false, error: "We couldn't start the payment. Please try again." };
  }
}

/** After Razorpay Checkout returns: verify the signature server-side and record the payment. */
export async function finishPayment(orderToken: string, r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
  const p = verifyLink(orderToken, "order");
  if (!p) return { ok: false as const, error: "This order link has expired." };
  const pay = await db.payment.findUnique({ where: { razorpayOrderId: String(r.razorpay_order_id) }, select: { orderId: true } });
  if (!pay || pay.orderId !== p.i) return { ok: false as const, error: "That payment doesn't belong to this order." };
  const res = await confirmPayment({ razorpayOrderId: String(r.razorpay_order_id), paymentId: String(r.razorpay_payment_id), signature: String(r.razorpay_signature) });
  return res.ok ? { ok: true as const, refunded: res.refunded } : res;
}

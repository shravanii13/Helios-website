"use client";

import { beginPayment, finishPayment } from "@/app/(site)/checkout/actions";

type RzpResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RzpInstance = { open(): void; on(event: "payment.failed", cb: (r: { error?: { description?: string } }) => void): void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RzpInstance;
  }
}

let loading: Promise<void> | null = null;
function loadCheckoutJs() {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("Couldn't load Razorpay. Check your connection and try again."));
    };
    document.body.appendChild(s);
  });
  return loading;
}

export type PayOutcome = { status: "paid"; refunded: boolean } | { status: "dismissed" } | { status: "error"; error: string };

/**
 * Open Razorpay Checkout for an order (UPI, cards, netbanking) and, on success,
 * send the signed response to the server, which verifies the signature before
 * recording anything. The browser never decides that an order is paid.
 */
export async function payOrder(orderToken: string): Promise<PayOutcome> {
  const start = await beginPayment(orderToken);
  if (!start.ok) return { status: "error", error: start.error };
  try {
    await loadCheckoutJs();
  } catch (e) {
    return { status: "error", error: (e as Error).message };
  }
  const c = start.checkout;
  return new Promise<PayOutcome>((resolve) => {
    const rzp = new window.Razorpay!({
      key: c.key,
      order_id: c.orderId,
      amount: c.amount,
      currency: c.currency,
      name: c.name,
      description: c.description,
      prefill: c.prefill,
      theme: { color: "#F5D000" },
      ...(c.timeoutSeconds ? { timeout: c.timeoutSeconds } : {}),
      handler: async (r: RzpResponse) => {
        const res = await finishPayment(orderToken, r);
        resolve(res.ok ? { status: "paid", refunded: res.refunded } : { status: "error", error: res.error });
      },
      modal: { ondismiss: () => resolve({ status: "dismissed" }), confirm_close: true },
    });
    rzp.on("payment.failed", () => {
      /* Razorpay shows the failure and lets the customer retry in the same window. */
    });
    rzp.open();
  });
}

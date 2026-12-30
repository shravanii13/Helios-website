import { createHmac } from "node:crypto";
import type { Page } from "@playwright/test";

/**
 * Hermetic Razorpay for E2E (see playwright.config.ts): the app talks to a local
 * mock of Razorpay's API with these test-only keys, and the browser gets a
 * stand-in for checkout.js whose "successful payment" carries a signature made
 * with the same key secret, exactly as Razorpay would. The server-side
 * verification is the real code. tests/e2e/razorpay-live.spec.ts drives the real
 * Razorpay test checkout when real test keys are available.
 */
export const E2E_RZP = {
  keyId: "rzp_test_e2e_mock",
  keySecret: "e2e_mock_key_secret",
  webhookSecret: "e2e_mock_webhook_secret",
  apiPort: 3199,
};

export async function stubRazorpayCheckout(page: Page, outcome: "pay" | "dismiss" = "pay") {
  await page.exposeFunction("__rzpSign", (orderId: string, paymentId: string) =>
    createHmac("sha256", E2E_RZP.keySecret).update(`${orderId}|${paymentId}`).digest("hex"),
  );
  await page.addInitScript((mode) => {
    type Opts = { order_id: string; handler: (r: unknown) => void; modal?: { ondismiss?: () => void } };
    const w = window as unknown as { Razorpay: unknown; __rzpOpened: Opts[]; __rzpSign: (o: string, p: string) => Promise<string> };
    w.__rzpOpened = [];
    w.Razorpay = class {
      constructor(private o: Opts) {}
      on() {}
      open() {
        w.__rzpOpened.push(this.o);
        setTimeout(async () => {
          if (mode === "dismiss") return this.o.modal?.ondismiss?.();
          const paymentId = `pay_E2E${Math.random().toString(36).slice(2, 12).toUpperCase()}`;
          this.o.handler({ razorpay_order_id: this.o.order_id, razorpay_payment_id: paymentId, razorpay_signature: await w.__rzpSign(this.o.order_id, paymentId) });
        }, 50);
      }
    };
  }, outcome);
}

import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { paymentSignature, verifyPaymentSignature, verifyWebhookSignature, webhookSignature } from "@/lib/shop/razorpay-signatures";

describe("Razorpay checkout signature", () => {
  const secret = "test_key_secret";
  it("matches Razorpay's documented formula: HMAC-SHA256(order_id|payment_id, key_secret)", () => {
    const expected = createHmac("sha256", secret).update("order_ABC|pay_XYZ").digest("hex");
    expect(paymentSignature("order_ABC", "pay_XYZ", secret)).toBe(expected);
    expect(verifyPaymentSignature({ orderId: "order_ABC", paymentId: "pay_XYZ", signature: expected }, secret)).toBe(true);
  });
  it("rejects a forged, swapped or empty signature", () => {
    const sig = paymentSignature("order_ABC", "pay_XYZ", secret);
    expect(verifyPaymentSignature({ orderId: "order_ABC", paymentId: "pay_OTHER", signature: sig }, secret)).toBe(false);
    expect(verifyPaymentSignature({ orderId: "order_ABC", paymentId: "pay_XYZ", signature: paymentSignature("order_ABC", "pay_XYZ", "wrong") }, secret)).toBe(false);
    expect(verifyPaymentSignature({ orderId: "order_ABC", paymentId: "pay_XYZ", signature: "" }, secret)).toBe(false);
    expect(verifyPaymentSignature({ orderId: "order_ABC", paymentId: "pay_XYZ", signature: "not-hex!" }, secret)).toBe(false);
    expect(verifyPaymentSignature({ orderId: "order_ABC", paymentId: "pay_XYZ", signature: sig }, "")).toBe(false);
  });
});

describe("Razorpay webhook signature", () => {
  const body = JSON.stringify({ event: "payment.captured", payload: {} });
  it("verifies HMAC-SHA256 of the raw body", () => {
    expect(verifyWebhookSignature(body, webhookSignature(body, "whsec"), "whsec")).toBe(true);
  });
  it("fails on a changed body, wrong secret, missing header or missing secret", () => {
    const sig = webhookSignature(body, "whsec");
    expect(verifyWebhookSignature(body + " ", sig, "whsec")).toBe(false);
    expect(verifyWebhookSignature(body, sig, "other")).toBe(false);
    expect(verifyWebhookSignature(body, null, "whsec")).toBe(false);
    expect(verifyWebhookSignature(body, sig, undefined)).toBe(false);
  });
});

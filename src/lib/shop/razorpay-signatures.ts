/**
 * Razorpay signature checks (pure, so they're unit-tested).
 *  - Checkout:  HMAC-SHA256(`${razorpay_order_id}|${razorpay_payment_id}`, key_secret) === razorpay_signature
 *  - Webhooks:  HMAC-SHA256(raw request body, webhook_secret) === X-Razorpay-Signature
 * Both compare in constant time.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

function safeEqualHex(expected: string, given: string | null | undefined) {
  if (!given || !/^[0-9a-f]+$/i.test(given)) return false;
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(given, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function paymentSignature(orderId: string, paymentId: string, keySecret: string) {
  return createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
}

export function verifyPaymentSignature(p: { orderId: string; paymentId: string; signature: string }, keySecret: string) {
  if (!keySecret || !p.orderId || !p.paymentId) return false;
  return safeEqualHex(paymentSignature(p.orderId, p.paymentId, keySecret), p.signature);
}

export function webhookSignature(rawBody: string, secret: string) {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

export function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string | undefined) {
  if (!secret) return false;
  return safeEqualHex(webhookSignature(rawBody, secret), signature);
}

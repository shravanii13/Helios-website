import "server-only";
import { DEMO_MODE } from "@/lib/flags";

/**
 * Minimal Razorpay REST client (Orders, Payments, Refunds), no SDK.
 * In demo mode it refuses anything but test keys (rzp_test_…), so a live key
 * pasted by mistake can never take real money from the concept demo.
 *
 * Tests point RAZORPAY_API_BASE at a local mock of Razorpay's API. It is only
 * honoured for localhost, so keys can never be sent to another host.
 */
function apiBase() {
  const o = process.env.RAZORPAY_API_BASE;
  if (o && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(o)) return o.replace(/\/$/, "");
  return "https://api.razorpay.com/v1";
}

export class RazorpayNotConfigured extends Error {}

export function razorpayKeys() {
  const id = process.env.RAZORPAY_KEY_ID ?? "";
  const secret = process.env.RAZORPAY_KEY_SECRET ?? "";
  if (!id || !secret) throw new RazorpayNotConfigured("Online payment isn't set up yet (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).");
  if (DEMO_MODE && !id.startsWith("rzp_test_")) throw new RazorpayNotConfigured("Demo mode only accepts Razorpay test keys (rzp_test_…).");
  return { id, secret };
}

export function razorpayConfigured() {
  try {
    razorpayKeys();
    return true;
  } catch {
    return false;
  }
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const { id, secret } = razorpayKeys();
  const res = await fetch(`${apiBase()}${path}`, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { description?: string } } & T;
  if (!res.ok) throw new Error(`Razorpay ${method} ${path} → ${res.status}: ${json.error?.description ?? "unknown error"}`);
  return json;
}

export type RzpOrder = { id: string; amount: number; currency: string; receipt: string; status: string };
export type RzpPayment = { id: string; order_id: string; amount: number; status: "created" | "authorized" | "captured" | "refunded" | "failed"; method?: string };
export type RzpRefund = { id: string; payment_id: string; amount: number; status: "pending" | "processed" | "failed" };

export const createRazorpayOrder = (amountPaise: number, receipt: string, notes: Record<string, string>) =>
  call<RzpOrder>("POST", "/orders", { amount: amountPaise, currency: "INR", receipt: receipt.slice(0, 40), notes });

export const fetchPayment = (paymentId: string) => call<RzpPayment>("GET", `/payments/${encodeURIComponent(paymentId)}`);

export const refundPayment = (paymentId: string, amountPaise: number, notes: Record<string, string>) =>
  call<RzpRefund>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise, speed: "normal", notes });

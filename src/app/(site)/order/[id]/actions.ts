"use server";

import { verifyLink } from "@/lib/links";
import { cancelOrder, orderPath } from "@/lib/shop/orders";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";

/** Customer cancellation from the signed order page: only before shipping; refunds go through Razorpay. */
export async function cancelOrderAction(token: string): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const rl = await rateLimit(`order-cancel:${await clientIpHash()}`, { limit: 10, windowSeconds: 600 });
  if (!rl.ok) return { ok: false, error: "Too many attempts. Please wait a few minutes." };
  const p = verifyLink(token, "order");
  if (!p) return { ok: false, error: "This order link has expired." };
  const o = await db.order.findUnique({ where: { id: p.i }, select: { id: true, accessVersion: true } });
  if (!o || o.accessVersion !== p.v) return { ok: false, error: "This order link has expired." };
  try {
    const r = await cancelOrder(o.id, "Cancelled by the customer before shipping.");
    return r.ok ? { ok: true, path: `${orderPath(o)}?cancelled=1` } : r;
  } catch (e) {
    console.error("cancelOrderAction failed", e);
    return { ok: false, error: "We couldn't cancel the order. Please contact us." };
  }
}

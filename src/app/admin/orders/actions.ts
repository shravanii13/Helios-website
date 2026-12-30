"use server";

import { z } from "zod";
import { ActionError, runStaff, str } from "@/lib/admin/action";
import { nextOrderSteps } from "@/lib/admin/flows";
import { db } from "@/lib/db";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import { advanceOrderStatus, cancelOrder, refundOrder } from "@/lib/shop/orders";

async function load(fd: FormData) {
  const o = await db.order.findUnique({ where: { id: str(fd, "id") } });
  if (!o) throw new ActionError("That order doesn't exist.");
  return o;
}

const tracking = z.object({
  courier: z.string().max(80),
  trackingUrl: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "The tracking link must start with https://" }).max(500)]),
  note: z.string().max(500),
});

export async function updateOrderStatus(fd: FormData) {
  await runStaff(fd, "/admin/orders", async (user) => {
    const o = await load(fd);
    const to = nextOrderSteps(o).find((s) => s === str(fd, "to"));
    if (!to) throw new ActionError("That status isn't available for this order. Reload the page.");
    const t = tracking.parse({ courier: str(fd, "courier"), trackingUrl: str(fd, "trackingUrl"), note: str(fd, "note") });
    await advanceOrderStatus(o.id, to, { courier: t.courier || undefined, trackingUrl: t.trackingUrl || undefined, note: t.note || undefined, actorId: user.id });
    return { action: "order.status", entity: "Order", entityId: o.id, diff: { from: o.status, to, ...t }, message: `${o.number}: ${to.replace(/_/g, " ").toLowerCase()}. Customer emailed.` };
  });
}

export async function cancelOrderAction(fd: FormData) {
  await runStaff(fd, "/admin/orders", async (user) => {
    const o = await load(fd);
    const reason = str(fd, "reason").slice(0, 300);
    if (reason.length < 3) throw new ActionError("Give a reason; the customer sees it.");
    const r = await cancelOrder(o.id, reason, user.id);
    if (!r.ok) throw new ActionError("This order can't be cancelled now. If it has shipped, use a refund instead.");
    return { action: "order.cancel", entity: "Order", entityId: o.id, diff: { reason }, message: `${o.number} cancelled. Any payment is being refunded and the customer has been emailed.` };
  });
}

export async function refundAction(fd: FormData) {
  await runStaff(fd, "/admin/orders", async (user) => {
    const o = await load(fd);
    const reason = str(fd, "reason").slice(0, 300);
    const amount = parseRupeesToPaise(str(fd, "amount"));
    if (reason.length < 3) throw new ActionError("Give a reason; the customer sees it.");
    if (!amount) throw new ActionError("Enter the refund amount in rupees, for example 250 or 250.50.");
    const refund = await refundOrder(o.id, amount, reason, { actorId: user.id, notice: "refunded" });
    if (!refund) throw new ActionError("That's more than what's left to refund, or this order has no captured payment.");
    return { action: "order.refund", entity: "Order", entityId: o.id, diff: { amountPaise: amount, reason, refundId: refund.id }, message: `Refund of ${formatINR(amount)} sent to Razorpay. Customer emailed.` };
  });
}

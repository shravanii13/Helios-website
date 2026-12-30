/** Allowed staff moves. The server enforces these; buttons are only drawn from them. */

export type Step = "CHECKED_IN" | "IN_SERVICE" | "READY" | "COMPLETED";

export function nextJobStep(kind: string, status: string): Step | null {
  // A test ride has nothing to work on: check the rider in, then complete.
  const flow = kind === "TEST_RIDE" ? ["BOOKED", "CHECKED_IN", "COMPLETED"] : ["BOOKED", "CHECKED_IN", "IN_SERVICE", "READY", "COMPLETED"];
  const i = flow.indexOf(status);
  return i >= 0 && i < flow.length - 1 ? (flow[i + 1] as Step) : null;
}

export type OrderStep = "CONFIRMED" | "PROCURING" | "IN_PRODUCTION" | "SHIPPED" | "READY_FOR_PICKUP" | "DELIVERED";

export function nextOrderSteps(o: { status: string; fulfilment: string; payOnConfirm: boolean; paidAt: Date | null }): OrderStep[] {
  if (["PENDING_PAYMENT", "CANCELLED", "DELIVERED"].includes(o.status)) return [];
  const handover: OrderStep = o.fulfilment === "PICKUP" ? "READY_FOR_PICKUP" : "SHIPPED";
  // A pre-order paid on confirmation waits at CONFIRMED until the money arrives.
  if (o.payOnConfirm && !o.paidAt) return o.status === "PLACED" ? ["CONFIRMED"] : [];
  const map: Record<string, OrderStep[]> = {
    PLACED: ["CONFIRMED", "PROCURING", "IN_PRODUCTION", handover],
    CONFIRMED: ["PROCURING", "IN_PRODUCTION", handover],
    PROCURING: ["IN_PRODUCTION", handover],
    IN_PRODUCTION: [handover],
    SHIPPED: ["DELIVERED"],
    READY_FOR_PICKUP: ["DELIVERED"],
  };
  return map[o.status] ?? [];
}

export function nextClaimSteps(status: string): ("UNDER_REVIEW" | "APPROVED" | "REJECTED" | "RESOLVED")[] {
  if (status === "SUBMITTED") return ["UNDER_REVIEW", "APPROVED", "REJECTED"];
  if (status === "UNDER_REVIEW") return ["APPROVED", "REJECTED"];
  if (status === "APPROVED" || status === "SERVICE_SCHEDULED") return ["RESOLVED"];
  return [];
}

/** Order, refund and quote emails. Same layout as the booking emails. */
import { formatINR } from "@/lib/money";
import { renderEmail, type EmailBlock } from "./layout";
import type { EmailAttachment } from "./transport";

export type OrderForEmail = {
  number: string;
  name: string;
  status: string;
  fulfilment: "PICKUP" | "DELIVERY";
  payOnConfirm: boolean;
  totalPaise: number;
  shippingPaise: number;
  deliveryEstimate: string | null;
  courier: string | null;
  trackingUrl: string | null;
  items: { name: string; partNumber: string; qty: number; unitPricePaise: number; preorder: boolean; leadTimeDays: number | null }[];
};

const itemRows = (o: OrderForEmail): [string, string][] => [
  ...o.items.map((i) => [`${i.qty} × ${i.name} (${i.partNumber})${i.preorder ? ` · pre-order${i.leadTimeDays ? `, ~${i.leadTimeDays} days` : ""}` : ""}`, formatINR(i.unitPricePaise * i.qty)] as [string, string]),
  ...(o.shippingPaise ? ([["Delivery", formatINR(o.shippingPaise)]] as [string, string][]) : []),
  ["Total", formatINR(o.totalPaise)],
];

const fulfilmentLine = (o: OrderForEmail) =>
  o.fulfilment === "PICKUP" ? "Pickup at Helios Workshop. We'll email you when it's ready." : `Delivery${o.deliveryEstimate ? `, estimated ${o.deliveryEstimate}` : ""}.`;

export function orderPaid(o: OrderForEmail, orderUrl: string, invoice: EmailAttachment) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${o.name}, thanks for your order. Payment received; your invoice is attached.` },
    { kind: "rows", rows: [["Order", o.number], ...itemRows(o)] },
    { kind: "p", text: fulfilmentLine(o) },
    { kind: "cta", label: "Track your order", url: orderUrl },
  ];
  return { subject: `Order ${o.number}: payment received`, ...renderEmail({ preheader: `Order ${o.number} · ${formatINR(o.totalPaise)}`, heading: "Order placed", blocks }), attachments: [invoice] };
}

export function preorderReceived(o: OrderForEmail, orderUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${o.name}, we've got your parts order. Nothing has been charged yet: we'll check availability and lead times, then email you a link to pay.` },
    { kind: "rows", rows: [["Order", o.number], ...itemRows(o)] },
    { kind: "cta", label: "View your order", url: orderUrl },
  ];
  return { subject: `Parts order ${o.number} received`, ...renderEmail({ preheader: "We'll confirm before you pay", heading: "Parts order received", blocks }) };
}

export function orderReadyToPay(o: OrderForEmail, orderUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${o.name}, we've confirmed your parts order. You can pay online now.` },
    { kind: "rows", rows: [["Order", o.number], ...itemRows(o)] },
    { kind: "cta", label: "Pay now", url: orderUrl },
  ];
  return { subject: `Order ${o.number} confirmed: ready to pay`, ...renderEmail({ preheader: "Your parts order is confirmed", heading: "Ready to pay", blocks }) };
}

const STATUS_TEXT: Record<string, string> = {
  CONFIRMED: "Your order is confirmed.",
  PROCURING: "We're sourcing the parts for your order.",
  IN_PRODUCTION: "Your parts are being made.",
  SHIPPED: "Your order is on its way.",
  READY_FOR_PICKUP: "Your order is ready to collect from Helios Workshop. Bring your order number.",
  DELIVERED: "Your order has been delivered.",
};

export function orderStatusChanged(o: OrderForEmail, orderUrl: string) {
  const rows: [string, string][] = [["Order", o.number], ["Status", o.status.replace(/_/g, " ").toLowerCase()]];
  if (o.courier) rows.push(["Courier", o.courier]);
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${o.name}, ${STATUS_TEXT[o.status] ?? "your order has been updated."}` },
    { kind: "rows", rows },
    ...(o.trackingUrl ? ([{ kind: "cta", label: "Track the parcel", url: o.trackingUrl }] as EmailBlock[]) : []),
    { kind: "cta", label: "View your order", url: orderUrl },
  ];
  return { subject: `Order ${o.number}: ${o.status.replace(/_/g, " ").toLowerCase()}`, ...renderEmail({ preheader: STATUS_TEXT[o.status] ?? "Order update", heading: "Order update", blocks }) };
}

export function orderCancelled(o: OrderForEmail, refundPaise: number | null, reason: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${o.name}, order ${o.number} has been cancelled. ${reason}` },
    ...(refundPaise
      ? ([{ kind: "note", text: `A refund of ${formatINR(refundPaise)} has been issued to your original payment method through Razorpay. Your bank shows it once it's processed.` }] as EmailBlock[])
      : []),
  ];
  return { subject: `Order ${o.number} cancelled`, ...renderEmail({ preheader: refundPaise ? `Refund of ${formatINR(refundPaise)} issued` : "Order cancelled", heading: "Order cancelled", blocks }) };
}

export function orderRefunded(o: OrderForEmail, refundPaise: number, reason: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${o.name}, we've issued a refund for order ${o.number}. ${reason}` },
    { kind: "note", text: `A refund of ${formatINR(refundPaise)} has been issued to your original payment method through Razorpay. Your bank shows it once it's processed.` },
  ];
  return { subject: `Refund for order ${o.number}`, ...renderEmail({ preheader: `Refund of ${formatINR(refundPaise)} issued`, heading: "Refund issued", blocks }) };
}

export function quoteReceived(q: { ref: string; name: string; items: { description: string; qty: number }[] }, quoteUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${q.name}, thanks for your quote request. We'll review it and email you a quote you can accept and pay online.` },
    { kind: "rows", rows: [["Request", q.ref], ...q.items.map((i) => [i.description, `× ${i.qty}`] as [string, string])] },
    { kind: "cta", label: "View your request", url: quoteUrl },
  ];
  return { subject: `Quote request ${q.ref} received`, ...renderEmail({ preheader: "We'll send a quote", heading: "Request received", blocks }) };
}

export function quoteReady(q: { ref: string; name: string; totalPaise: number; validUntil: Date | null }, quoteUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${q.name}, your quote is ready.` },
    { kind: "rows", rows: [["Request", q.ref], ["Quoted total", formatINR(q.totalPaise)], ...(q.validUntil ? ([["Valid until", q.validUntil.toISOString().slice(0, 10)]] as [string, string][]) : [])] },
    { kind: "cta", label: "Review and accept", url: quoteUrl },
  ];
  return { subject: `Your quote ${q.ref} is ready`, ...renderEmail({ preheader: `Quote total ${formatINR(q.totalPaise)}`, heading: "Your quote", blocks }) };
}

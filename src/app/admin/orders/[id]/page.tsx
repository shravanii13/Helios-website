import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm, Check, Choice, Flash, PageTitle, Panel, Table, Text, when, words, type SearchParams } from "@/components/admin/ui";
import { nextOrderSteps } from "@/lib/admin/flows";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { cancelOrderAction, refundAction, updateOrderStatus } from "../actions";

export const instant = false;
export const metadata: Metadata = { title: "Order" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  await requireStaff();
  const { id } = await params;
  const o = await db.order.findUnique({
    where: { id },
    include: { items: true, events: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "desc" } }, refunds: { orderBy: { createdAt: "asc" } } },
  });
  if (!o) notFound();
  const back = `/admin/orders/${o.id}`;
  const steps = nextOrderSteps(o);
  const captured = o.payments.find((p) => p.status === "CAPTURED" || p.status === "PARTIALLY_REFUNDED");
  const refundable = captured ? captured.amountPaise - o.refunds.filter((r) => r.paymentId === captured.id && r.status !== "FAILED").reduce((n, r) => n + r.amountPaise, 0) : 0;
  const cancellable = ["PENDING_PAYMENT", "PLACED", "CONFIRMED", "PROCURING", "IN_PRODUCTION", "READY_FOR_PICKUP"].includes(o.status);
  const address = [o.addressLine1, o.addressLine2, o.city, o.state, o.pincode].filter(Boolean).join(", ");
  return (
    <>
      <PageTitle>{o.number}</PageTitle>
      <Flash searchParams={searchParams} />
      <p>
        <strong>{words(o.status)}</strong> · {words(o.fulfilment)} · {o.paidAt ? `Paid ${when(o.paidAt)}` : "Not paid"}
        {o.payOnConfirm && " · pre-order, pay on confirmation"}
      </p>
      <p className="mb-6 text-steel">
        {o.name} · {o.email} · {o.phone}
        {address && ` · ${address}`}
      </p>
      <Panel title="Items">
        <Table caption="Items" head={["Item", "Part number", "Qty", "Unit price"]} rows={o.items.map((i) => ({ key: i.id, cells: [i.name, i.partNumber, i.qty, formatINR(i.unitPricePaise)] }))} />
        <p>
          Delivery {formatINR(o.shippingPaise)} · <strong>Total {formatINR(o.totalPaise)}</strong>
        </p>
      </Panel>
      {steps.length > 0 && (
        <Panel title="Update status">
          <ActionForm action={updateOrderStatus} back={back} hidden={{ id: o.id }} submit="Update and email customer" label="Update status" className="grid gap-3 sm:grid-cols-2">
            <Choice label="New status" name="to" options={steps.map((s) => [s, words(s)] as const)} />
            <Text label="Note (optional)" name="note" maxLength={500} />
            <Text label="Courier" name="courier" maxLength={80} defaultValue={o.courier ?? ""} />
            <Text label="Tracking link" name="trackingUrl" type="url" defaultValue={o.trackingUrl ?? ""} />
          </ActionForm>
        </Panel>
      )}
      {cancellable && (
        <Panel title="Cancel order">
          <ActionForm action={cancelOrderAction} back={back} hidden={{ id: o.id }} submit="Cancel order" variant="destructive" label="Cancel order">
            <Text label="Reason (the customer sees this)" name="reason" required minLength={3} maxLength={300} />
            <Check label="Yes, cancel: restore stock and refund anything paid" required />
          </ActionForm>
        </Panel>
      )}
      {refundable > 0 && (
        <Panel title="Refund">
          <p className="text-steel">Up to {formatINR(refundable)} can still be refunded.</p>
          <ActionForm action={refundAction} back={back} hidden={{ id: o.id }} submit="Send refund" variant="destructive" label="Refund">
            <Text label="Amount (₹)" name="amount" inputMode="decimal" required />
            <Text label="Refund reason (the customer sees this)" name="reason" required minLength={3} maxLength={300} />
            <Check label="Yes, send this refund through Razorpay" required />
          </ActionForm>
        </Panel>
      )}
      {o.refunds.length > 0 && (
        <Panel title="Refunds">
          <Table caption="Refunds" head={["When", "Amount", "Status", "Reason"]} rows={o.refunds.map((r) => ({ key: r.id, cells: [when(r.createdAt), formatINR(r.amountPaise), words(r.status), r.reason] }))} />
        </Panel>
      )}
      <Panel title="History">
        <Table caption="History" head={["When", "Status", "Note", "Tracking"]} rows={o.events.map((e) => ({ key: e.id, cells: [when(e.createdAt), words(e.status), e.note ?? "—", e.courier ?? "—"] }))} />
      </Panel>
    </>
  );
}

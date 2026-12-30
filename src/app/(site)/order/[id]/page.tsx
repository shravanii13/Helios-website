import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Check, Download, ExternalLink } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/field";
import { HudFrame, SectionHeading } from "@/components/brand/brand";
import { OrderActions } from "@/components/shop/order-actions";
import { formatIST } from "@/lib/booking/time";
import { formatINR } from "@/lib/money";
import { orderFromToken, orderPath } from "@/lib/shop/orders";
import { releaseExpiredReservations } from "@/lib/shop/stock";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

const LABEL: Record<string, string> = {
  PENDING_PAYMENT: "Awaiting payment",
  PLACED: "Placed",
  CONFIRMED: "Confirmed",
  PROCURING: "Procuring",
  IN_PRODUCTION: "In production",
  SHIPPED: "Shipped",
  READY_FOR_PICKUP: "Ready for pickup",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export default function OrderPage(props: PageProps<"/order/[id]">) {
  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <Suspense fallback={<p className="hud-label text-steel">Loading your order…</p>}>
        <OrderDetails {...props} />
      </Suspense>
    </div>
  );
}

async function OrderDetails({ params, searchParams }: PageProps<"/order/[id]">) {
  await connection();
  const [{ id: token }, sp] = await Promise.all([params, searchParams]);
  await releaseExpiredReservations(db);
  const o = await orderFromToken(token);
  if (!o) {
    return (
      <>
        <SectionHeading as="h1" eyebrow="Order" title="Link expired" />
        <p className="mt-6 text-steel">This order link is no longer valid. Use the link in your latest email, or track your order with its number.</p>
        <Button asChild className="mt-8">
          <Link href="/orders/track">Track an order</Link>
        </Button>
      </>
    );
  }

  const flow =
    o.fulfilment === "PICKUP"
      ? ["PLACED", "CONFIRMED", o.payOnConfirm ? "PROCURING" : null, "READY_FOR_PICKUP", "DELIVERED"]
      : ["PLACED", "CONFIRMED", o.payOnConfirm ? "PROCURING" : null, "SHIPPED", "DELIVERED"];
  const steps = flow.filter((s): s is string => Boolean(s));
  const reached = new Set<string>(o.events.map((e) => e.status));
  const paid = Boolean(o.paidAt);
  const canPay = (o.status === "PENDING_PAYMENT" && !o.payOnConfirm) || (o.payOnConfirm && o.status === "CONFIRMED" && !paid);
  const canCancel = ["PENDING_PAYMENT", "PLACED", "CONFIRMED", "PROCURING", "IN_PRODUCTION", "READY_FOR_PICKUP"].includes(o.status);
  const refund = o.refunds[0];
  const shippedEvent = [...o.events].reverse().find((e) => e.trackingUrl || e.courier);
  const path = orderPath(o);
  const preorderPath = typeof sp.preorder === "string" && sp.preorder.startsWith("/order/") ? sp.preorder : null;

  return (
    <>
      <SectionHeading as="h1" eyebrow={`Order ${o.number}`} title={o.status === "CANCELLED" ? "Order cancelled" : o.payOnConfirm && !paid ? "Parts order" : "Your order"} />

      <div className="mt-6 space-y-3" aria-live="polite">
        {sp.paid && <FormAlert kind="success" title="Payment received">Thanks! We&rsquo;ve emailed your invoice to {o.email}.</FormAlert>}
        {sp.placed && <FormAlert kind="success" title="Pre-order placed">Nothing has been charged. We&rsquo;ll confirm availability and email you a link to pay.</FormAlert>}
        {sp.unpaid && o.status === "PENDING_PAYMENT" && (
          <FormAlert kind="error" title="Payment not completed">
            Your items are held for a short while. Use &ldquo;Pay now&rdquo; below to finish, or the order cancels itself.
          </FormAlert>
        )}
        {typeof sp.payerror === "string" && <FormAlert kind="error" title="Payment problem">{sp.payerror}</FormAlert>}
        {sp.cancelled && <FormAlert kind="success" title="Order cancelled">{refund ? `A refund of ${formatINR(refund.amountPaise)} has been issued through Razorpay.` : "Nothing was charged."}</FormAlert>}
        {preorderPath && (
          <p className="text-sm">
            Your pre-order items are in a separate order:{" "}
            <Link href={preorderPath} className="underline decoration-helios-yellow underline-offset-4">
              view the pre-order
            </Link>
            .
          </p>
        )}
      </div>

      {o.status !== "CANCELLED" && o.status !== "PENDING_PAYMENT" && (
        <ol aria-label="Order progress" className="mt-8 grid gap-2 sm:grid-cols-5">
          {steps.map((s) => {
            const done = reached.has(s) || o.status === s;
            return (
              <li key={s} className={cn("flex min-h-12 items-center gap-2 border px-3 text-sm", done ? "border-helios-yellow" : "border-graphite text-steel")}>
                {done && <Check aria-hidden="true" className="size-4 shrink-0 text-helios-yellow" />}
                {LABEL[s]}
                <span className="sr-only">{done ? "(done)" : "(not yet)"}</span>
              </li>
            );
          })}
        </ol>
      )}

      <HudFrame className="mt-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="hud-label text-steel">Status: <span className="text-bone">{LABEL[o.status]}</span></p>
        </div>
        <ul className="divide-y divide-graphite border-y border-graphite text-sm">
          {o.items.map((i) => (
            <li key={i.id} className="flex flex-wrap justify-between gap-3 py-3">
              <span>
                {i.qty} × {i.name} <span className="font-hud text-xs text-steel">{i.partNumber}</span>
                {i.preorder && <span className="block text-xs text-steel">Pre-order{i.leadTimeDays ? ` · about ${i.leadTimeDays} days` : ""}</span>}
              </span>
              <span className="font-hud">{formatINR(i.unitPricePaise * i.qty)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>{o.fulfilment === "PICKUP" ? "Pickup at the workshop" : `Delivery${o.deliveryEstimate ? ` (about ${o.deliveryEstimate})` : ""}`}</dt>
            <dd className="font-hud">{o.shippingPaise ? formatINR(o.shippingPaise) : "Free"}</dd>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd className="font-hud">{formatINR(o.totalPaise)}</dd>
          </div>
          <div className="flex justify-between text-steel">
            <dt>Payment</dt>
            <dd>{paid ? `Paid ${formatIST(o.paidAt!, "d MMM yyyy")}` : o.payOnConfirm ? "Pay once we confirm" : "Not yet paid"}</dd>
          </div>
          {refund && (
            <div className="flex justify-between text-steel">
              <dt>Refund</dt>
              <dd>
                {formatINR(refund.amountPaise)} · {refund.status.toLowerCase()}
              </dd>
            </div>
          )}
        </dl>
        {o.fulfilment === "DELIVERY" && (
          <p className="text-sm text-steel">Delivering to {[o.addressLine1, o.addressLine2, o.city, o.state, o.pincode].filter(Boolean).join(", ")}</p>
        )}
        {shippedEvent && (
          <p className="text-sm">
            {shippedEvent.courier && <>Courier: {shippedEvent.courier}. </>}
            {shippedEvent.trackingUrl && (
              <a href={shippedEvent.trackingUrl} rel="noopener noreferrer" target="_blank" className="inline-flex items-center gap-1 underline decoration-helios-yellow underline-offset-4">
                Track the parcel <ExternalLink aria-hidden="true" className="size-3.5" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
          </p>
        )}
        {paid && (
          <Button asChild variant="secondary" size="sm">
            <a href={`/api/invoice/${token}`}>
              <Download aria-hidden="true" /> Download invoice (PDF)
            </a>
          </Button>
        )}
      </HudFrame>

      {(canPay || canCancel) && (
        <section aria-label="Order actions" className="mt-8">
          <OrderActions token={token} path={path} canPay={canPay} canCancel={canCancel} paid={paid} />
        </section>
      )}

      <section aria-labelledby="hist-h" className="mt-10">
        <h2 id="hist-h" className="text-2xl">
          History
        </h2>
        <ol className="mt-3 space-y-2 text-sm">
          {o.events.map((e) => (
            <li key={e.id} className="flex flex-wrap gap-x-3">
              <span className="font-hud text-steel">{formatIST(e.createdAt, "d MMM, h:mm a")}</span>
              <span>{LABEL[e.status] ?? e.status}</span>
              {e.note && <span className="text-steel">· {e.note}</span>}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { OptionCard } from "@/components/booking/test-ride-flow";
import { placeOrder, type CheckoutState } from "@/app/(site)/checkout/actions";
import { deliveryPriced, deliveryQuote, noDeliveryMessage, type ShippingRules } from "@/lib/shop/shipping";
import { formatINR } from "@/lib/money";
import { payOrder } from "./razorpay-pay";

/** Checkout form (PROMPT.md §4.7): guest checkout, pickup or delivery by pincode, then Razorpay. */
export function CheckoutForm({ leadDays, hasPayNow, hasOnConfirm , rules: shipping }: { rules: ShippingRules; leadDays: number; hasPayNow: boolean; hasOnConfirm: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<CheckoutState, FormData>(placeOrder, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [fulfilment, setFulfilment] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [pincode, setPincode] = useState("");
  const [consent, setConsent] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);
  const err = state.status === "error" ? state.errors ?? {} : {};
  const quote = fulfilment === "DELIVERY" && pincode.length === 6 ? deliveryQuote(pincode, leadDays, shipping) : null;

  // Orders exist: pay the pay-now one in Razorpay, or go straight to the pre-order.
  useEffect(() => {
    if (state.status !== "ok") return;
    if (!state.payNow) {
      router.push(`${state.onConfirmPath}?placed=1`);
      return;
    }
    const pay = state.payNow;
    let cancelled = false;
    (async () => {
      setPaying("Opening secure payment…");
      const r = await payOrder(pay.orderToken);
      if (cancelled) return;
      const extra = state.onConfirmPath ? `&preorder=${encodeURIComponent(state.onConfirmPath)}` : "";
      if (r.status === "paid") router.push(`${pay.path}?paid=1${extra}`);
      else if (r.status === "dismissed") router.push(`${pay.path}?unpaid=1${extra}`);
      else router.push(`${pay.path}?payerror=${encodeURIComponent(r.error)}${extra}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [state, router]);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <fieldset className="space-y-5">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">Your details</legend>
        <Field label="Full name" required error={err.name}>
          {(p) => <Input {...p} name="name" autoComplete="name" />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Mobile number" required error={err.phone}>
            {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" />}
          </Field>
          <Field label="Email" required error={err.email} hint="Order confirmation and invoice go here.">
            {(p) => <Input {...p} name="email" type="email" autoComplete="email" />}
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">Pickup or delivery</legend>
        <input type="hidden" name="fulfilment" value={fulfilment} />
        <div className="grid gap-3 sm:grid-cols-2">
          {shipping.pickup.enabled && (
            <OptionCard name="fulfil" checked={fulfilment === "PICKUP"} onChange={() => setFulfilment("PICKUP")}>
              <span className="font-semibold">{shipping.pickup.label}</span>
              <span className="block text-sm text-steel">{shipping.pickup.note}</span>
            </OptionCard>
          )}
          <OptionCard name="fulfil" checked={fulfilment === "DELIVERY"} onChange={() => setFulfilment("DELIVERY")}>
            <span className="font-semibold">Deliver to me</span>
            <span className="block text-sm text-steel">{deliveryPriced(shipping) ? "Fee and estimate by pincode." : "Charges and times to be confirmed."}</span>
          </OptionCard>
        </div>
        {fulfilment === "DELIVERY" && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Address line 1" required error={err.line1} className="sm:col-span-2">
              {(p) => <Input {...p} name="line1" autoComplete="address-line1" />}
            </Field>
            <Field label="Address line 2" error={err.line2} className="sm:col-span-2">
              {(p) => <Input {...p} name="line2" autoComplete="address-line2" />}
            </Field>
            <Field label="City" required error={err.city}>
              {(p) => <Input {...p} name="city" autoComplete="address-level2" />}
            </Field>
            <Field label="State" required error={err.state}>
              {(p) => <Input {...p} name="state" autoComplete="address-level1" />}
            </Field>
            <Field label="Pincode" required error={err.pincode}>
              {(p) => <Input {...p} name="pincode" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))} />}
            </Field>
            <div className="self-end pb-2 text-sm" aria-live="polite">
              {pincode.length === 6 &&
                (quote ? (
                  <p>
                    {quote.zone}: <strong>{formatINR(quote.feePaise)}</strong>, about <strong>{quote.label}</strong>
                  </p>
                ) : (
                  <p className="text-destructive">{noDeliveryMessage(shipping)}</p>
                ))}
            </div>
          </div>
        )}
      </fieldset>

      {hasPayNow && hasOnConfirm && (
        <p className="border-l-4 border-helios-yellow bg-carbon p-3 text-sm">
          Your cart becomes two orders: items you pay for now, and pre-orders we&rsquo;ll confirm before you pay.{fulfilment === "DELIVERY" && " Each order ships, and is charged delivery, separately."}
        </p>
      )}

      <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="process and deliver this order and send you related messages" error={err.consent} />

      {state.status === "error" && (
        <FormAlert kind="error" title="We couldn't place the order">
          {state.message}
          {state.problems && (
            <ul className="mt-2 list-disc pl-5">
              {state.problems.map((p) => (
                <li key={p.name}>
                  {p.name}: {p.reason}
                </li>
              ))}
            </ul>
          )}
        </FormAlert>
      )}
      {paying && <FormAlert kind="success" title="Order created">{paying} Complete the payment in the Razorpay window.</FormAlert>}

      <Button type="submit" size="lg" disabled={pending || paying !== null}>
        {pending ? "Placing order…" : hasPayNow ? "Place order and pay" : "Place pre-order"}
      </Button>
      <p className="text-xs text-steel">Payments are handled by Razorpay (UPI, cards, netbanking). We never see your card or UPI details.</p>
    </form>
  );
}

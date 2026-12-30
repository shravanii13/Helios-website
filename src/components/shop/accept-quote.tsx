"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormAlert } from "@/components/forms/field";
import { OptionCard } from "@/components/booking/test-ride-flow";
import { acceptQuoteAction } from "@/app/(site)/parts/quote/actions";
import { deliveryPriced, deliveryQuote, noDeliveryMessage, type ShippingRules } from "@/lib/shop/shipping";
import { formatINR } from "@/lib/money";
import { payOrder } from "./razorpay-pay";

/** Accept a quote (pickup or delivery), then pay with Razorpay. */
export function AcceptQuote({ token, leadDays, rules }: { token: string; leadDays: number; rules: ShippingRules }) {
  const router = useRouter();
  const [fulfilment, setFulfilment] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [a, setA] = useState({ line1: "", line2: "", city: "", state: "", pincode: "" });
  const [err, setErr] = useState<{ message?: string; fields?: Record<string, string> }>({});
  const [pending, start] = useTransition();
  const q = fulfilment === "DELIVERY" && a.pincode.length === 6 ? deliveryQuote(a.pincode, leadDays, rules) : null;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <OptionCard name="q-fulfil" checked={fulfilment === "PICKUP"} onChange={() => setFulfilment("PICKUP")}>
          <span className="font-semibold">Pick up at the workshop</span>
          <span className="block text-sm text-steel">Free</span>
        </OptionCard>
        <OptionCard name="q-fulfil" checked={fulfilment === "DELIVERY"} onChange={() => setFulfilment("DELIVERY")}>
          <span className="font-semibold">Deliver to me</span>
          <span className="block text-sm text-steel">{deliveryPriced(rules) ? "Fee by pincode" : "To be confirmed"}</span>
        </OptionCard>
      </div>
      {fulfilment === "DELIVERY" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["line1", "Address line 1", true],
              ["line2", "Address line 2", false],
              ["city", "City", true],
              ["state", "State", true],
              ["pincode", "Pincode", true],
            ] as const
          ).map(([k, label, req]) => (
            <Field key={k} label={label} required={req} error={err.fields?.[k]} className={k.startsWith("line") ? "sm:col-span-2" : undefined}>
              {(p) => <Input {...p} value={a[k]} onChange={(e) => setA({ ...a, [k]: k === "pincode" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value })} />}
            </Field>
          ))}
          {a.pincode.length === 6 && !q && <p className="text-sm text-destructive sm:col-span-2">{noDeliveryMessage(rules)}</p>}
          {q && (
            <p className="text-sm sm:col-span-2">
              Delivery {formatINR(q.feePaise)}, about {q.label}
            </p>
          )}
        </div>
      )}
      {err.message && <FormAlert kind="error" title="That didn't work">{err.message}</FormAlert>}
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setErr({});
            const r = await acceptQuoteAction(token, { fulfilment, ...a });
            if (!r.ok) return setErr({ message: r.error, fields: r.errors });
            const pay = await payOrder(r.orderToken);
            router.push(pay.status === "paid" ? `${r.path}?paid=1` : pay.status === "dismissed" ? `${r.path}?unpaid=1` : `${r.path}?payerror=${encodeURIComponent(pay.error)}`);
          })
        }
      >
        {pending ? "Working…" : "Accept and pay"}
      </Button>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FormAlert } from "@/components/forms/field";
import { cancelOrderAction } from "@/app/(site)/order/[id]/actions";
import { payOrder } from "./razorpay-pay";

/** "Pay now" and "Cancel order" on the signed order page. */
export function OrderActions({ token, path, canPay, canCancel, paid }: { token: string; path: string; canPay: boolean; canCancel: boolean; paid: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        {canPay && (
          <Button
            size="lg"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await payOrder(token);
                if (r.status === "paid") router.replace(`${path}?paid=1`);
                else if (r.status === "error") setError(r.error);
              })
            }
          >
            {pending ? "Opening payment…" : "Pay now"}
          </Button>
        )}
        {canCancel && (
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" disabled={pending}>
                Cancel order
              </Button>
            </DialogTrigger>
            <DialogContent className="border-graphite bg-carbon">
              <DialogHeader>
                <DialogTitle className="font-display text-2xl font-extrabold italic uppercase">Cancel this order?</DialogTitle>
                <DialogDescription>{paid ? "We'll refund the full amount to your original payment method through Razorpay." : "Nothing has been charged, so there's nothing to refund."}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="destructive"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await cancelOrderAction(token);
                      if (r.ok) router.replace(r.path);
                      else setError(r.error);
                    })
                  }
                >
                  {pending ? "Cancelling…" : "Yes, cancel"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
      {error && <FormAlert kind="error" title="That didn't work">{error}</FormAlert>}
    </div>
  );
}

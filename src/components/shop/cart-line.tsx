"use client";

import { useTransition } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { setCartQty } from "@/app/(site)/cart/actions";

/** Quantity controls for one cart line. The server action refreshes the page with fresh prices and stock. */
export function CartLineControls({ itemId, qty, name }: { itemId: string; qty: number; name: string }) {
  const [pending, start] = useTransition();
  const set = (n: number) => start(async () => void (await setCartQty(itemId, n)));
  return (
    <div className="flex items-center gap-2" aria-busy={pending}>
      <div className="flex items-center border border-input" role="group" aria-label={`Quantity of ${name}`}>
        <button type="button" disabled={pending || qty <= 1} onClick={() => set(qty - 1)} className="grid size-11 place-items-center hover:bg-graphite disabled:opacity-40" aria-label={`One fewer ${name}`}>
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <output className="w-9 text-center font-hud">{qty}</output>
        <button type="button" disabled={pending || qty >= 20} onClick={() => set(qty + 1)} className="grid size-11 place-items-center hover:bg-graphite disabled:opacity-40" aria-label={`One more ${name}`}>
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
      <button type="button" disabled={pending} onClick={() => set(0)} className="grid size-11 place-items-center text-steel hover:text-bone" aria-label={`Remove ${name}`}>
        <Trash2 aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

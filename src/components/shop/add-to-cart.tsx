"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Minus, Plus, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/field";
import { addToCart } from "@/app/(site)/cart/actions";

/** Quantity stepper + add to cart. Works for in-stock items and pre-orders. */
export function AddToCart({ productId, stock, preorder, label = "Add to cart" }: { productId: string; stock: number; preorder: string; label?: string }) {
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const unavailable = stock === 0 && preorder === "NONE";
  const willPreorder = qty > stock && preorder !== "NONE";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center border border-input" role="group" aria-label="Quantity">
          <button type="button" className="grid size-11 place-items-center hover:bg-graphite disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="One fewer">
            <Minus aria-hidden="true" className="size-4" />
          </button>
          <output aria-live="polite" className="w-10 text-center font-hud">{qty}</output>
          <button type="button" className="grid size-11 place-items-center hover:bg-graphite disabled:opacity-40" onClick={() => setQty((q) => Math.min(20, q + 1))} disabled={qty >= 20} aria-label="One more">
            <Plus aria-hidden="true" className="size-4" />
          </button>
        </div>
        <Button
          type="button"
          size="lg"
          disabled={unavailable || pending}
          onClick={() =>
            start(async () => {
              const r = await addToCart(productId, qty);
              setMsg(r.ok ? { ok: true, text: `Added ${qty} to your cart (${r.count} item${r.count === 1 ? "" : "s"} in total).` } : { ok: false, text: r.error });
            })
          }
        >
          <ShoppingCart aria-hidden="true" /> {unavailable ? "Out of stock" : pending ? "Adding…" : willPreorder ? "Add as pre-order" : label}
        </Button>
      </div>
      {willPreorder && stock > 0 && <p className="text-sm text-steel">Only {stock} in stock: with {qty}, this line is pre-ordered.</p>}
      <div aria-live="polite">
        {msg &&
          (msg.ok ? (
            <FormAlert kind="success" title="Added to cart">
              {msg.text}{" "}
              <Link href="/cart" className="underline decoration-helios-yellow underline-offset-2">
                View cart
              </Link>
            </FormAlert>
          ) : (
            <FormAlert kind="error" title="Couldn't add that">
              {msg.text}
            </FormAlert>
          ))}
      </div>
    </div>
  );
}

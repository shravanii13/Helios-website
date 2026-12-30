"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addToCart } from "@/app/(site)/cart/actions";

/** One-click "add to parts order" for the parts list. */
export function QuickAdd({ productId, name, disabled, preorder }: { productId: string; name: string; disabled: boolean; preorder: boolean }) {
  const [state, setState] = useState<"idle" | "added" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  if (disabled) return <span className="text-sm text-steel">Unavailable · <Link href="/parts/quote" className="underline">ask for a quote</Link></span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant={state === "added" ? "secondary" : "default"}
        disabled={pending}
        aria-label={`${preorder ? "Pre-order" : "Add"} ${name}`}
        onClick={() =>
          start(async () => {
            const r = await addToCart(productId, 1);
            setState(r.ok ? "added" : "error");
            setMsg(r.ok ? "Added" : r.error);
          })
        }
      >
        {state === "added" ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />} {preorder ? "Pre-order" : "Add"}
      </Button>
      <span role="status" className="text-xs text-steel">
        {state !== "idle" && msg}
        {state === "added" && (
          <>
            {" · "}
            <Link href="/cart" className="underline">
              cart
            </Link>
          </>
        )}
      </span>
    </span>
  );
}

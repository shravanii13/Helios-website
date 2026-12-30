import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/brand/brand";
import { CartLineControls } from "@/components/shop/cart-line";
import { getCart } from "@/lib/shop/cart";
import { formatINR } from "@/lib/money";
import { classify, split } from "@/lib/shop/pricing";

export const metadata: Metadata = { title: "Your cart", robots: { index: false, follow: true } };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Shop" title="Your cart" />
      <Suspense fallback={<p className="hud-label mt-8 text-steel">Loading your cart…</p>}>
        <CartContents />
      </Suspense>
    </div>
  );
}

const MODE_NOTE = { stock: null, "pay-now": "Pre-order · paid now", "on-confirm": "Pre-order · pay when we confirm" } as const;

async function CartContents() {
  const cart = await getCart();
  if (!cart?.items.length) {
    return (
      <div className="mt-8 space-y-6">
        <p className="text-steel">Your cart is empty.</p>
        <Button asChild>
          <Link href="/shop">Browse parts</Link>
        </Button>
      </div>
    );
  }
  // Fresh prices and stock, every time the cart is shown.
  const { priced, problems } = classify(cart.items.map((i) => ({ product: i.product, qty: i.qty })));
  const s = split(priced);
  const modeOf = new Map(priced.map((l) => [l.product.id, l.mode]));
  const problemOf = new Map(problems.map((p) => [p.productId, p]));

  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_20rem]">
      <ul className="divide-y divide-graphite border-y border-graphite">
        {cart.items.map((i) => {
          const mode = modeOf.get(i.productId);
          const problem = problemOf.get(i.productId);
          return (
            <li key={i.id} className="flex flex-wrap items-center gap-4 py-4">
              <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                <Link href={`/shop/${i.product.slug}`} className="font-semibold hover:underline">
                  {i.product.name}
                </Link>
                <p className="font-hud text-xs text-steel">{i.product.partNumber}</p>
                {i.product.gstIncluded === false && <p className="text-xs text-bone">GST extra</p>}
                {mode && MODE_NOTE[mode] && <p className="text-xs text-bone">{MODE_NOTE[mode]}</p>}
                {problem && (
                  <p className="text-sm text-destructive">
                    {problem.reason === "only-n-left" ? `Only ${problem.available} left: lower the quantity.` : problem.reason === "out-of-stock" ? "Out of stock: remove it to continue." : "No longer available: remove it to continue."}
                  </p>
                )}
              </div>
              <CartLineControls itemId={i.id} qty={i.qty} name={i.product.name} />
              <p className="ml-auto w-24 text-right font-hud">{i.product.pricePaise === null ? "Price TBC" : formatINR(i.product.pricePaise * i.qty)}</p>
            </li>
          );
        })}
      </ul>

      <aside aria-labelledby="sum-h" className="h-fit space-y-4 border border-graphite bg-carbon p-5">
        <h2 id="sum-h" className="text-2xl">
          Summary
        </h2>
        <dl className="space-y-2 text-sm">
          {s.payNow.length > 0 && (
            <div className="flex justify-between gap-3">
              <dt>Pay now</dt>
              <dd className="font-hud">{formatINR(s.payNowSubtotal)}</dd>
            </div>
          )}
          {s.onConfirm.length > 0 && (
            <div className="flex justify-between gap-3">
              <dt>Pay when confirmed</dt>
              <dd className="font-hud">{formatINR(s.onConfirmSubtotal)}</dd>
            </div>
          )}
        </dl>
        <p className="text-xs text-steel">Delivery or free workshop pickup is chosen at checkout. Prices include GST where applicable.</p>
        {s.onConfirm.length > 0 && <p className="text-xs text-steel">Pre-orders paid on confirmation become a separate order. Nothing is charged until we confirm.</p>}
        {problems.length > 0 ? (
          <p className="text-sm text-destructive">Fix the items marked above to continue.</p>
        ) : (
          <Button asChild className="w-full">
            <Link href="/checkout">Checkout</Link>
          </Button>
        )}
      </aside>
    </div>
  );
}

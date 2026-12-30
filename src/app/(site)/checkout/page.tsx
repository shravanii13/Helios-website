import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/brand/brand";
import { CheckoutForm } from "@/components/shop/checkout-form";
import { shipping } from "@/lib/shop/shipping";
import { getCart } from "@/lib/shop/cart";
import { formatINR } from "@/lib/money";
import { classify, split } from "@/lib/shop/pricing";
import { razorpayConfigured } from "@/lib/shop/razorpay";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Shop" title="Checkout" className="mb-10" />
      <Suspense fallback={<p className="hud-label text-steel">Loading checkout…</p>}>
        <CheckoutContents />
      </Suspense>
    </div>
  );
}

async function CheckoutContents() {
  const cart = await getCart();
  if (!cart?.items.length) {
    return (
      <div className="space-y-6">
        <p className="text-steel">Your cart is empty.</p>
        <Button asChild>
          <Link href="/shop">Browse parts</Link>
        </Button>
      </div>
    );
  }
  const { priced, problems } = classify(cart.items.map((i) => ({ product: i.product, qty: i.qty })));
  if (problems.length) {
    return (
      <div className="space-y-6">
        <p>Some items in your cart can&rsquo;t be ordered right now.</p>
        <Button asChild>
          <Link href="/cart">Review your cart</Link>
        </Button>
      </div>
    );
  }
  const s = split(priced);
  const payOnline = razorpayConfigured();

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      {s.payNow.length > 0 && !payOnline ? (
        <div className="space-y-4">
          <p className="border-l-4 border-gt-red-bright bg-carbon p-4">Online payment isn&rsquo;t switched on yet, so checkout is closed. Please contact us to order.</p>
          <Button asChild>
            <Link href="/contact">Contact us</Link>
          </Button>
        </div>
      ) : (
        <CheckoutForm rules={shipping} leadDays={Math.max(s.payNowLeadDays, s.onConfirmLeadDays)} hasPayNow={s.payNow.length > 0} hasOnConfirm={s.onConfirm.length > 0} />
      )}

      <aside aria-labelledby="order-sum" className="h-fit space-y-4 border border-graphite bg-carbon p-5 lg:sticky lg:top-24">
        <h2 id="order-sum" className="text-2xl">
          Your order
        </h2>
        <ul className="space-y-3 text-sm">
          {priced.map((l) => (
            <li key={l.product.id} className="flex justify-between gap-3">
              <span>
                {l.qty} × {l.product.name}
                {l.mode !== "stock" && <span className="block text-xs text-steel">{l.mode === "pay-now" ? "Pre-order · paid now" : "Pre-order · pay when confirmed"}</span>}
              </span>
              <span className="font-hud">{formatINR(l.linePaise)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 border-t border-graphite pt-3 text-sm">
          {s.payNow.length > 0 && (
            <div className="flex justify-between">
              <dt>Pay now (before delivery)</dt>
              <dd className="font-hud">{formatINR(s.payNowSubtotal)}</dd>
            </div>
          )}
          {s.onConfirm.length > 0 && (
            <div className="flex justify-between">
              <dt>Pay when confirmed</dt>
              <dd className="font-hud">{formatINR(s.onConfirmSubtotal)}</dd>
            </div>
          )}
        </dl>
        <p className="text-xs text-steel">Prices are checked again when you place the order. In-stock items are held for 30 minutes while you pay.</p>
      </aside>
    </div>
  );
}

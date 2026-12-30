import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/field";
import { HudFrame, SectionHeading } from "@/components/brand/brand";
import { AcceptQuote } from "@/components/shop/accept-quote";
import { shipping } from "@/lib/shop/shipping";
import { formatIST } from "@/lib/booking/time";
import { formatINR } from "@/lib/money";
import { orderPath } from "@/lib/shop/orders";
import { quotedItem, quoteExpired, quoteFromToken, requestedItem } from "@/lib/shop/quotes";

export const metadata: Metadata = { title: "Your quote", robots: { index: false, follow: false } };

const STATUS: Record<string, string> = { REQUESTED: "Requested: we're preparing your quote", QUOTED: "Quote ready", ACCEPTED: "Accepted: awaiting payment", PAID: "Paid", DECLINED: "Declined", EXPIRED: "Expired" };

export default function QuoteTokenPage(props: PageProps<"/quote/[token]">) {
  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <Suspense fallback={<p className="hud-label text-steel">Loading your quote…</p>}>
        <QuoteDetails {...props} />
      </Suspense>
    </div>
  );
}

async function QuoteDetails({ params, searchParams }: PageProps<"/quote/[token]">) {
  await connection();
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const q = await quoteFromToken(token);
  if (!q) {
    return (
      <>
        <SectionHeading as="h1" eyebrow="Quote" title="Link expired" />
        <p className="mt-6 text-steel">This quote link is no longer valid. Use the link in your latest email.</p>
      </>
    );
  }
  const requested = z.array(requestedItem).parse(q.items);
  const quoted = q.quotedItems ? z.array(quotedItem).parse(q.quotedItems) : null;
  const expired = quoteExpired(q.validUntil);

  return (
    <>
      <SectionHeading as="h1" eyebrow={`Quote request ${q.ref}`} title={quoted ? "Your quote" : "Request received"} />
      <div className="mt-6" aria-live="polite">
        {sp.new && <FormAlert kind="success" title="Request sent">We&rsquo;ve emailed you this page&rsquo;s link and will email again when your quote is ready.</FormAlert>}
      </div>
      <p className="hud-label mt-6 text-steel">
        Status: <span className="text-bone">{expired && q.status === "QUOTED" ? "Expired" : STATUS[q.status]}</span>
      </p>

      <HudFrame className="mt-6 space-y-4">
        <h2 className="text-2xl">You asked for</h2>
        <ul className="divide-y divide-graphite border-y border-graphite text-sm">
          {requested.map((i, n) => (
            <li key={n} className="flex justify-between gap-3 py-2.5">
              <span>
                {i.description} {i.partNumber && <span className="font-hud text-xs text-steel">{i.partNumber}</span>}
              </span>
              <span className="font-hud">× {i.qty}</span>
            </li>
          ))}
        </ul>
        {q.notes && <p className="whitespace-pre-line text-sm text-steel">{q.notes}</p>}
        {q.uploads.length > 0 && <p className="text-sm text-steel">{q.uploads.length} drawing(s) attached.</p>}
      </HudFrame>

      {quoted && (
        <section aria-labelledby="quoted-h" className="mt-8 space-y-4">
          <h2 id="quoted-h" className="text-3xl">
            Our quote
          </h2>
          <ul className="divide-y divide-graphite border-y border-graphite text-sm">
            {quoted.map((i, n) => (
              <li key={n} className="grid grid-cols-[1fr_auto] gap-3 py-2.5">
                <span>
                  {i.qty} × {i.description}
                  {i.leadTimeDays ? <span className="block text-xs text-steel">About {i.leadTimeDays} days to make</span> : null}
                </span>
                <span className="font-hud">{formatINR(i.unitPricePaise * i.qty)}</span>
              </li>
            ))}
            <li className="flex justify-between py-3 text-base font-semibold">
              <span>Total (before delivery)</span>
              <span className="font-hud">{formatINR(q.quotedTotalPaise ?? 0)}</span>
            </li>
          </ul>
          {q.staffNote && <p className="border-l-4 border-helios-yellow bg-carbon p-3 text-sm">{q.staffNote}</p>}
          {q.validUntil && <p className="text-sm text-steel">Valid until {formatIST(q.validUntil, "d MMMM yyyy")}.</p>}
          {q.status === "QUOTED" && !expired && <AcceptQuote rules={shipping} token={token} leadDays={Math.max(0, ...quoted.map((i) => i.leadTimeDays ?? 0))} />}
          {q.order && (
            <Button asChild variant="outline">
              <Link href={orderPath(q.order)}>View the order</Link>
            </Button>
          )}
        </section>
      )}
    </>
  );
}

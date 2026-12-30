import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { ComingSoon, SectionHeading } from "@/components/brand/brand";
import { QuickAdd } from "@/components/shop/quick-add";
import { StockBadge } from "@/components/shop/product-card";
import { formatPrice, gstNote } from "@/lib/money";
import { findProducts, listSubsystems, subsystemLabel, subsystemSlug } from "@/lib/shop/catalogue";

export const metadata: Metadata = {
  title: "Find a part",
  description: "Find Helios parts by part number or subsystem, see lead times, and pre-order parts that aren't in stock.",
};

export default function PartsPage({ searchParams }: PageProps<"/parts">) {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Parts & orders" title="Find a part">
        <p>
          Search by part number, or browse by subsystem. Parts that aren&rsquo;t in stock can be pre-ordered. For bulk or custom work,{" "}
          <Link href="/parts/quote" className="underline decoration-helios-yellow underline-offset-4">
            request a quote
          </Link>
          .
        </p>
      </SectionHeading>
      <Suspense fallback={<p className="hud-label mt-10 text-steel">Loading parts…</p>}>
        <PartsList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PartsList({ searchParams }: { searchParams: PageProps<"/parts">["searchParams"] }) {
  const sp = await searchParams;
  const pn = typeof sp.pn === "string" ? sp.pn.slice(0, 60) : "";
  const categories = await listSubsystems();
  const subsystem = categories.find((c) => subsystemSlug(c) === sp.subsystem) ?? (pn ? undefined : categories[0]);
  if ((await findProducts({})).length === 0)
    return (
      <ComingSoon className="mt-10">
        <p>The parts list hasn&rsquo;t been published yet. <Link href="/parts/quote" className="underline decoration-helios-yellow underline-offset-4">Ask us for a quote</Link> for what you need.</p>
      </ComingSoon>
    );
  const parts = await findProducts({ q: pn || undefined, subsystem: pn ? undefined : subsystem });

  return (
    <>
      <form method="get" action="/parts" role="search" aria-label="Part number lookup" className="mt-10 flex flex-wrap items-end gap-3">
        <label className="min-w-64 flex-1 space-y-1.5 text-sm">
          <span className="font-medium">Part number or name</span>
          <span className="relative block">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-steel" />
            <input name="pn" defaultValue={pn} spellCheck={false} className="h-11 w-full rounded-sm border border-input bg-black/25 pl-9 pr-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]" />
          </span>
        </label>
        <Button type="submit">Look up</Button>
      </form>

      {!pn && (
        <nav aria-label="Subsystems" className="mt-8">
          <ul className="flex flex-wrap gap-2">
            {categories.map((k) => (
              <li key={k}>
                <Link
                  href={`/parts?subsystem=${subsystemSlug(k)}`}
                  aria-current={k === subsystem ? "page" : undefined}
                  className={cn("hud-label inline-flex min-h-11 items-center border px-3", k === subsystem ? "border-helios-yellow bg-helios-yellow text-asphalt" : "border-graphite hover:border-bone/60")}
                >
                  {subsystemLabel(k)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <section aria-labelledby="parts-h" className="mt-8">
        <h2 id="parts-h" className="text-3xl">
          {pn ? `Results for “${pn}”` : subsystemLabel(subsystem!)}
        </h2>
        {parts.length === 0 ? (
          <p className="mt-4 text-steel">
            No matching parts. <Link href={`/parts/quote${pn ? `?pn=${encodeURIComponent(pn)}` : ""}`} className="underline decoration-helios-yellow underline-offset-4">Ask us for a quote</Link> instead.
          </p>
        ) : (
          <div role="region" aria-labelledby="parts-h" tabIndex={0} className="relative mt-4 overflow-x-auto border border-graphite">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-carbon">
                <tr>
                  <th scope="col" className="p-3"><span className="hud-label text-steel">Part no.</span></th>
                  <th scope="col" className="p-3"><span className="hud-label text-steel">Part</span></th>
                  <th scope="col" className="p-3"><span className="hud-label text-steel">Availability</span></th>
                  <th scope="col" className="p-3 text-right"><span className="hud-label text-steel">Price</span></th>
                  <th scope="col" className="p-3"><span className="sr-only">Add</span></th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => (
                  <tr key={p.id} className="border-t border-graphite">
                    <td className="p-3 font-hud">{p.partNumber}</td>
                    <td className="p-3">
                      <Link href={`/shop/${p.slug}`} className="hover:underline">
                        {p.name}
                      </Link>
                    </td>
                    <td className="p-3">
                      <StockBadge p={p} />
                    </td>
                    <td className="p-3 text-right font-hud">{formatPrice(p.pricePaise)}{p.pricePaise !== null && gstNote(p.gstIncluded) ? ` ${gstNote(p.gstIncluded)}` : ""}</td>
                    <td className="p-3">
                      <QuickAdd productId={p.id} name={p.name} disabled={p.pricePaise === null || (p.stock === 0 && p.preorder === "NONE")} preorder={p.stock === 0} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

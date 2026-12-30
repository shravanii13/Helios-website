import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { cacheLife, cacheTag } from "next/cache";
import { Button } from "@/components/ui/button";
import { ComingSoon, SectionHeading } from "@/components/brand/brand";
import { ProductCard } from "@/components/shop/product-card";
import { db } from "@/lib/db";
import { parseRupeesToPaise } from "@/lib/money";
import { findProducts, listSubsystems, subsystemLabel, subsystemSlug } from "@/lib/shop/catalogue";

export const metadata: Metadata = {
  title: "Shop parts & gear",
  description: "Helios spares, safety gear and Team Helios Racing merchandise: filter by subsystem, compatible variant and price, or search by part number.",
};

async function getVariants() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db.variant.findMany({ where: { active: true }, select: { slug: true, name: true }, orderBy: { sort: "asc" } });
}

const selectCls = "h-11 w-full rounded-sm border border-input bg-black/25 px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";

export default function ShopPage({ searchParams }: PageProps<"/shop">) {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Shop" title="Parts & gear">
        <p>In-stock spares, safety gear and team merchandise. Need something made to order? Try <Link href="/parts" className="underline decoration-helios-yellow underline-offset-4">Find a part</Link>.</p>
      </SectionHeading>
      <Suspense fallback={<p className="hud-label mt-10 text-steel">Loading parts…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/shop">["searchParams"] }) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const categories = await listSubsystems();
  const subsystem = categories.find((c) => subsystemSlug(c) === one("subsystem"));
  const max = one("max") ? parseRupeesToPaise(one("max")!) : null;
  const filters = { q: one("q")?.slice(0, 80), subsystem, variant: one("variant"), maxPaise: max ?? undefined, inStock: one("instock") === "1" };
  const [products, variants] = await Promise.all([findProducts(filters), getVariants()]);
  const groups = categories.map((key) => [key, products.filter((p) => p.subsystem === key)] as const).filter(([, ps]) => ps.length);
  const active = Object.values(filters).some(Boolean);

  if (!active && products.length === 0)
    return (
      <ComingSoon className="mt-10">
        <p>Parts and gear will be listed here once the team publishes them. Need something now? <Link href="/parts/quote" className="underline decoration-helios-yellow underline-offset-4">Ask us for a quote</Link>.</p>
      </ComingSoon>
    );

  return (
    <>
      <form method="get" action="/shop" role="search" aria-label="Filter parts" className="mt-10 grid gap-4 border border-graphite bg-carbon p-4 md:grid-cols-[2fr_1fr_1fr_1fr_auto] md:items-end">
        <label className="space-y-1.5 text-sm">
          <span className="font-medium">Search name or part number</span>
          <span className="relative block">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-steel" />
            <input name="q" defaultValue={filters.q} className={`${selectCls} pl-9`} placeholder="e.g. brake pad" />
          </span>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-medium">Subsystem</span>
          <select name="subsystem" defaultValue={subsystem ? subsystemSlug(subsystem) : ""} className={selectCls}>
            <option value="">All</option>
            {categories.map((k) => (
              <option key={k} value={subsystemSlug(k)}>
                {subsystemLabel(k)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-medium">Fits variant</span>
          <select name="variant" defaultValue={filters.variant ?? ""} className={selectCls}>
            <option value="">Any</option>
            {variants.map((v) => (
              <option key={v.slug} value={v.slug}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-medium">Max price (₹)</span>
          <input name="max" inputMode="numeric" defaultValue={one("max") ?? ""} className={selectCls} placeholder="Any" />
        </label>
        <div className="flex flex-col gap-3">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="instock" value="1" defaultChecked={filters.inStock} className="size-5 accent-[var(--helios-yellow)]" /> In stock only
          </label>
          <div className="flex gap-2">
            <Button type="submit" size="sm">
              Apply
            </Button>
            {active && (
              <Button asChild size="sm" variant="ghost">
                <Link href="/shop">Clear</Link>
              </Button>
            )}
          </div>
        </div>
      </form>

      <p className="mt-6 text-sm text-steel" aria-live="polite">
        {products.length} {products.length === 1 ? "item" : "items"}
        {active ? " match your filters" : ""}
      </p>

      {products.length === 0 ? (
        <p className="mt-6">Nothing matches. Try fewer filters, or <Link href="/parts/quote" className="underline decoration-helios-yellow underline-offset-4">ask us for a quote</Link>.</p>
      ) : (
        groups.map(([key, ps]) => (
          <section key={key} aria-labelledby={`g-${subsystemSlug(key)}`} className="mt-10">
            <h2 id={`g-${subsystemSlug(key)}`} className="text-3xl">
              {subsystemLabel(key)}
            </h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {ps.map((p) => (
                <li key={p.id}>
                  <ProductCard p={p} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

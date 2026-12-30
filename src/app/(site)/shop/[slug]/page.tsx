import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddToCart } from "@/components/shop/add-to-cart";
import { ProductCard, ProductImage, StockBadge } from "@/components/shop/product-card";
import { formatPrice, gstNote } from "@/lib/money";
import { productBySlug, productDetail, productMeta, productSlugs, relatedProducts, subsystemLabel, subsystemSlug } from "@/lib/shop/catalogue";

/** Known parts are prerendered, so their title and description are in the first HTML. New ones render on demand. */
export async function generateStaticParams() {
  const slugs = await productSlugs();
  // Cache Components needs at least one entry, even with an empty catalogue.
  return (slugs.length ? slugs : ["none"]).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/shop/[slug]">): Promise<Metadata> {
  const p = await productMeta((await params).slug);
  return p ? { title: `${p.name} (${p.partNumber})`, description: p.description.slice(0, 160) } : { title: "Part not found" };
}

export default function ProductPage(props: PageProps<"/shop/[slug]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-8 md:px-6 md:pt-12">
      <Suspense fallback={<p className="hud-label text-steel">Loading part…</p>}>
        <Product {...props} />
      </Suspense>
    </div>
  );
}

async function Product({ params }: PageProps<"/shop/[slug]">) {
  const { slug } = await params;
  const p = await productDetail(slug);
  if (!p) notFound();
  const specs = p.specs as { label: string; value: string; unit: string | null }[];

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-steel">
        <ol className="flex flex-wrap gap-2">
          <li>
            <Link href="/shop" className="hover:text-bone">
              Shop
            </Link>{" "}
            /
          </li>
          <li>
            <Link href={`/shop?subsystem=${subsystemSlug(p.subsystem)}`} className="hover:text-bone">
              {subsystemLabel(p.subsystem)}
            </Link>{" "}
            /
          </li>
          <li aria-current="page" className="text-bone">
            {p.name}
          </li>
        </ol>
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <ProductImage p={p} className="border border-graphite" />
        <div className="space-y-5">
          <h1 className="text-4xl md:text-5xl">{p.name}</h1>
          <p className="font-hud text-sm text-steel">
            Part no. {p.partNumber} · SKU {p.sku}
          </p>
          <p>
            <span className="font-display text-5xl font-extrabold italic">{formatPrice(p.pricePaise)}</span>{" "}
            {p.pricePaise !== null && <span className="text-sm text-steel">{gstNote(p.gstIncluded) ?? "incl. GST where applicable"}</span>}
          </p>
          {/* Stock is read on every request; the rest of the page is prerendered. */}
          <Suspense fallback={<p className="hud-label min-h-40 text-steel">Checking stock…</p>}>
            <Availability slug={slug} />
          </Suspense>
          <p className="text-steel">{p.description}</p>
          <dl className="divide-y divide-graphite border-y border-graphite text-sm">
            <div className="grid grid-cols-[8rem_1fr] gap-3 py-2.5">
              <dt className="text-steel">Fits</dt>
              <dd>{p.fits.length ? p.fits.map((f) => f.variant.name).join(", ") : "Not vehicle-specific"}</dd>
            </div>
            {p.leadTimeDays !== null && (
              <div className="grid grid-cols-[8rem_1fr] gap-3 py-2.5">
                <dt className="text-steel">Lead time</dt>
                <dd>About {p.leadTimeDays} days when not in stock</dd>
              </div>
            )}
            {specs.map((s) => (
              <div key={s.label} className="grid grid-cols-[8rem_1fr] gap-3 py-2.5">
                <dt className="text-steel">{s.label}</dt>
                <dd>
                  {s.value}
                  {s.unit ? ` ${s.unit}` : ""}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <Suspense fallback={null}>
        <Related id={p.id} subsystem={p.subsystem} />
      </Suspense>
    </>
  );
}

async function Availability({ slug }: { slug: string }) {
  const p = await productBySlug(slug);
  if (!p) return <p>This part is no longer available.</p>;
  return (
    <div className="space-y-5">
      <StockBadge p={p} />
      {p.stock === 0 && p.preorder === "PAY_ON_CONFIRM" && (
        <p className="border-l-4 border-helios-yellow bg-carbon p-3 text-sm">Pre-order now, pay later: we confirm availability and lead time first, then email you a link to pay.</p>
      )}
      {p.stock === 0 && p.preorder === "PAY_NOW" && <p className="border-l-4 border-helios-yellow bg-carbon p-3 text-sm">Pre-order: paid now, shipped when ready.</p>}
      {p.pricePaise === null ? (
        <p className="text-sm">
          The price isn&rsquo;t set yet.{" "}
          <Link href="/parts/quote" className="underline decoration-helios-yellow underline-offset-4">
            Ask us for a quote
          </Link>
          .
        </p>
      ) : (
        <AddToCart productId={p.id} stock={p.stock} preorder={p.preorder} />
      )}
    </div>
  );
}

async function Related(p: { id: string; subsystem: Parameters<typeof relatedProducts>[0]["subsystem"] }) {
  await connection();
  const related = await relatedProducts(p);
  if (!related.length) return null;
  return (
    <section aria-labelledby="related-h" className="mt-16">
      <h2 id="related-h" className="text-3xl">
        Related parts
      </h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {related.map((r) => (
          <li key={r.id}>
            <ProductCard p={r} />
          </li>
        ))}
      </ul>
    </section>
  );
}

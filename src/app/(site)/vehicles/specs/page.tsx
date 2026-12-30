import { gstNote } from "@/lib/money";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Download } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Price, SectionHeading } from "@/components/brand/brand";
import { SpecGroupNav } from "@/components/vehicle/spec-group-nav";
import { VariantGallery } from "@/components/vehicle/variant-gallery";
import { getVariantsFull } from "@/lib/catalogue/queries";

export const metadata: Metadata = {
  title: "Specifications",
  description: "Full specification sheet for each Helios variant: powertrain, performance, chassis, suspension, brakes, dimensions, electronics and safety.",
};

export default function SpecsPage({ searchParams }: PageProps<"/vehicles/specs">) {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Vehicle · Specifications" title="Specifications">
        <p>One spec sheet per variant, in consistent units.</p>
      </SectionHeading>
      {/* ?v= picks the variant; read at request time, streamed into the static shell. */}
      <Suspense fallback={<p className="hud-label mt-10 text-steel">Loading specifications…</p>}>
        <SpecSheet searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SpecSheet({ searchParams }: { searchParams: PageProps<"/vehicles/specs">["searchParams"] }) {
  const [{ v }, variants] = await Promise.all([searchParams, getVariantsFull()]);
  const variant = variants.find((x) => x.slug === v) ?? variants[0];
  if (!variant) return <p className="mt-10">No variants published yet.</p>;

  return (
    <>
      <div className="mt-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <nav aria-label="Variant">
          <p className="hud-label mb-2 text-steel">Variant</p>
          <ul className="flex flex-wrap gap-2">
            {variants.map((x) => (
              <li key={x.slug}>
                <Link
                  href={`/vehicles/specs?v=${x.slug}`}
                  scroll={false}
                  aria-current={x.slug === variant.slug ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center border px-4 font-display text-base font-semibold uppercase tracking-[0.06em]",
                    x.slug === variant.slug ? "border-helios-yellow bg-helios-yellow text-asphalt" : "border-graphite hover:border-bone/60",
                  )}
                >
                  {x.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <Button asChild variant="outline">
          <a href={`/api/spec-sheet/${variant.slug}`} download>
            <Download aria-hidden="true" /> Download spec sheet (PDF)
          </a>
        </Button>
      </div>

      <div className="mt-8 flex flex-wrap items-baseline justify-between gap-4 border-y border-graphite py-5">
        <div>
          <h2 className="text-4xl">
            {variant.name}
          </h2>
          <p className="mt-1 text-sm text-steel">{variant.tagline}</p>
        </div>
        <Price paise={variant.basePricePaise} from lakh size="md" note={gstNote(variant.gstIncluded)} />
      </div>

      <VariantGallery key={variant.slug} name={variant.name} images={variant.gallery} className="mt-8" />

      {variant.specGroups.length > 0 ? (
        <div className="mt-6">
          <SpecGroupNav groups={variant.specGroups.map(({ key, title }) => ({ key, title }))} />
        </div>
      ) : (
        <p className="mt-8 border-l-4 border-helios-yellow bg-carbon p-4">Specifications are to be confirmed. They&rsquo;ll be listed here as the team publishes them.</p>
      )}

      <div className="mt-8 space-y-12">
        {variant.specGroups.map((g) => (
          <section key={g.key} id={g.key} aria-labelledby={`${g.key}-h`} className="scroll-mt-36">
            <h3 id={`${g.key}-h`} className="text-3xl">
              {g.title}
            </h3>
            <dl className="mt-4 divide-y divide-graphite border-y border-graphite">
              {g.items.map((i) => (
                <div key={i.key} className="grid grid-cols-[1fr_auto] items-baseline gap-4 py-3 sm:grid-cols-[1.2fr_1fr]">
                  <dt className="text-steel">{i.label}</dt>
                  <dd className="text-right font-hud tabular-nums sm:text-left">
                    {i.value ? (
                      <>
                        <span className="text-lg font-semibold text-bone">{i.value}</span>
                        {i.unit && <span className="ml-1 text-steel">{i.unit}</span>}
                      </>
                    ) : (
                      <span className="text-steel">TBC</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Hazard, SectionHeading } from "@/components/brand/brand";
import { VariantCard } from "@/components/vehicle/variant-card";
import { CompareTable } from "@/components/vehicle/compare-table";
import { getVariantsFull } from "@/lib/catalogue/queries";

export const metadata: Metadata = {
  title: "Variants",
  description: "Compare Helios Farm, Helios Defence and Helios Mining side by side: power, battery, performance, chassis, brakes, weight and price.",
};

export default async function VariantsPage() {
  const variants = await getVariantsFull();

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pb-14 pt-10 md:px-6 md:pt-14">
        <SectionHeading as="h1" eyebrow="Vehicle · Variants" title="Choose your Helios">
          <p>Pick a variant to configure, or compare them line by line below.</p>
        </SectionHeading>

        <ul className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {variants.map((v) => (
            <li key={v.slug} className="flex">
              <VariantCard v={v} headingLevel="h2" showImage className="w-full">
                <Button asChild size="sm">
                  <Link href={`/vehicles/configure?v=${v.slug}`}>Configure</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/vehicles/specs?v=${v.slug}`}>Full specs</Link>
                </Button>
              </VariantCard>
            </li>
          ))}
        </ul>
      </div>

      <Hazard thin />

      <section id="compare" aria-labelledby="compare-title" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-14 md:px-6">
        <SectionHeading eyebrow="Side by side" title={<span id="compare-title">Compare variants</span>} className="mb-8" />
        <CompareTable variants={variants} />
      </section>
    </>
  );
}

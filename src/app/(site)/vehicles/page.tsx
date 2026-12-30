import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hazard, SectionHeading } from "@/components/brand/brand";
import { HeliosWordmark } from "@/components/brand/helios-wordmark";
import { VehicleViewer } from "@/components/vehicle/vehicle-viewer";
import { VariantCard } from "@/components/vehicle/variant-card";
import { getVariantsFull, getVehicle } from "@/lib/catalogue/queries";

export const metadata: Metadata = {
  title: "Vehicles",
  description: "Explore Helios electric all-terrain vehicles in 3D and compare Helios Farm, Helios Defence and Helios Mining.",
};

export default async function VehiclesPage() {
  const [vehicle, variants] = await Promise.all([getVehicle(), getVariantsFull()]);
  const base = variants[0];

  return (
    <>
      <section aria-labelledby="vehicle-title" className="mx-auto grid max-w-7xl gap-10 px-4 pb-14 pt-10 md:px-6 md:pt-14 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
        <div className="space-y-6 lg:sticky lg:top-24">
          <p className="hud-label text-helios-yellow">Vehicle · Overview</p>
          <h1 id="vehicle-title" className="m-0">
            <HeliosWordmark className="text-8xl" />
          </h1>
          <p className="font-display text-3xl font-extrabold italic uppercase leading-tight">{vehicle.tagline}</p>
          <p className="max-w-prose text-steel">
            {vehicle.overview}
          </p>
          <div className="flex flex-wrap gap-4">
            <Button asChild size="lg">
              <Link href="/vehicles/configure">Configure yours</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/test-ride">Book a test ride</Link>
            </Button>
          </div>
        </div>

        <div>
          <VehicleViewer
            name={vehicle.name}
            modelPath={vehicle.modelPath}
            posterPath={vehicle.posterPath}
            images={vehicle.images}
            hotspots={vehicle.hotspots}
            specGroups={base?.specGroups}
            variantSlug={base?.slug}
            materials={base?.liveries[0]?.materials}
            showParts
          />
          {base && <p className="mt-2 text-xs text-steel">Part specs shown for {base.name}. Compare every variant on the specs page.</p>}
        </div>
      </section>

      <Hazard />

      <section aria-labelledby="vehicle-variants" className="mx-auto max-w-7xl px-4 py-16 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading eyebrow="Line-up" title={<span id="vehicle-variants">Variants</span>} />
          <Button asChild variant="link">
            <Link href="/vehicles/variants#compare">
              Compare side by side <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <ul className="mt-10 grid gap-6 md:grid-cols-3">
          {variants.map((v) => (
            <li key={v.slug} className="flex">
              <VariantCard v={v} href={`/vehicles/variants#${v.slug}`} className="w-full" />
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Next steps" className="border-t border-graphite bg-carbon">
        <ul className="mx-auto grid max-w-7xl gap-px bg-graphite sm:grid-cols-3">
          {[
            { href: "/vehicles/specs", label: "Full specifications", sub: "Every number, grouped by system, with a PDF" },
            { href: "/vehicles/configure", label: "Configure", sub: "Variant, livery and add-ons, with an EMI estimate" },
            { href: "/finance", label: "Finance", sub: "Options and an EMI calculator" },
          ].map((l) => (
            <li key={l.href} className="bg-carbon">
              <Link href={l.href} className="group flex h-full flex-col gap-2 p-6 hover:bg-graphite/60 md:p-8">
                <span className="flex items-center gap-2 font-display text-2xl font-extrabold italic uppercase">
                  {l.label} <ArrowRight aria-hidden="true" className="size-5 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
                </span>
                <span className="text-sm text-steel">{l.sub}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

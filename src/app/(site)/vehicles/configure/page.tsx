import type { Metadata } from "next";
import { Suspense } from "react";
import { SectionHeading } from "@/components/brand/brand";
import { Configurator } from "@/components/configurator/configurator";
import { getFinanceOptions, getVariantsFull, getVehicle } from "@/lib/catalogue/queries";

export const metadata: Metadata = {
  title: "Configure your Helios",
  description: "Build your Helios: choose a variant, livery and add-ons, see the total and an indicative EMI, and share your build.",
};

export default async function ConfigurePage() {
  const [vehicle, variants, finance] = await Promise.all([getVehicle(), getVariantsFull(), getFinanceOptions()]);
  const viewer = {
    name: vehicle.name,
    modelPath: vehicle.modelPath,
    posterPath: vehicle.posterPath,
    images: vehicle.images,
    hotspots: vehicle.hotspots,
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Vehicle · Configure" title="Build your Helios" className="mb-10" />
      {/* The configuration lives in the URL (?v=&c=&a=&s=), read on the client. */}
      <Suspense fallback={<p className="hud-label text-steel">Loading configurator…</p>}>
        <Configurator variants={variants} finance={finance} viewer={viewer} />
      </Suspense>
    </div>
  );
}

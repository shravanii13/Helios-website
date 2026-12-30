import Link from "next/link";
import { ArrowRight, Bike, Cog, ShoppingBag, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hazard, HudFrame, SectionHeading } from "@/components/brand/brand";
import { HeliosWordmark } from "@/components/brand/helios-wordmark";
import { VehicleViewer } from "@/components/vehicle/vehicle-viewer";
import { VariantCard } from "@/components/vehicle/variant-card";
import { getFaqs, getVariantsFull, getVehicle } from "@/lib/catalogue/queries";

export default async function HomePage() {
  const [vehicle, variants, faqs] = await Promise.all([getVehicle(), getVariantsFull(), getFaqs(5)]);

  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────── */}
      <section aria-labelledby="hero-title" className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-1/4 top-0 h-full w-3/4 -skew-x-12 bg-gradient-to-b from-helios-yellow/[0.07] to-transparent"
        />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 pt-10 md:px-6 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-20">
          <div className="space-y-6 motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700">
            <p className="hud-label text-helios-yellow">Team Helios Racing · Electric vehicles</p>
            <h1 id="hero-title" className="m-0">
            <HeliosWordmark className="text-8xl md:text-9xl" />
            </h1>
            <p className="max-w-xl font-display text-3xl font-extrabold italic uppercase leading-tight md:text-4xl">
              {vehicle.tagline}
            </p>
            <p className="max-w-xl text-lg text-steel">
              {vehicle.heroCopy}
            </p>
            <div className="flex flex-wrap gap-4 pt-2">
              <Button asChild size="lg">
                <Link href="/test-ride">Book a test ride</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/vehicles/configure">Configure yours</Link>
              </Button>
            </div>
          </div>

          {/* 3D viewer: lazy-loaded GLB, or photos / "coming soon" until the model exists. */}
          <VehicleViewer
            name={vehicle.name}
            modelPath={vehicle.modelPath}
            posterPath={vehicle.posterPath}
            images={vehicle.images}
            hotspots={vehicle.hotspots}
            specGroups={variants[0]?.specGroups}
            variantSlug={variants[0]?.slug}
            materials={variants[0]?.liveries[0]?.materials}
          />
        </div>
        <Hazard />
      </section>

      {/* ── Variants strip ───────────────────────────────────── */}
      <section aria-labelledby="variants-title" className="mx-auto max-w-7xl px-4 py-16 md:px-6 md:py-20">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading eyebrow="Choose your Helios" title={<span id="variants-title">Variants</span>} />
          <Button asChild variant="link">
            <Link href="/vehicles/variants">
              Compare all variants <ArrowRight aria-hidden="true" />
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

      {/* ── Four big CTAs ────────────────────────────────────── */}
      <section aria-labelledby="cta-title" className="border-y border-graphite bg-carbon">
        <h2 id="cta-title" className="sr-only">
          What would you like to do?
        </h2>
        <ul className="mx-auto grid max-w-7xl gap-px bg-graphite sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: "/test-ride", label: "Book a test ride", sub: "Supervised rides at our workshop", Icon: Bike },
            { href: "/vehicles/configure", label: "Configure", sub: "Variant, livery, add-ons", Icon: Cog },
            { href: "/shop", label: "Shop parts", sub: "Spares, safety gear and merchandise", Icon: ShoppingBag },
            { href: "/service", label: "Book service", sub: "Workshop slots and warranty work", Icon: Wrench },
          ].map(({ href, label, sub, Icon }) => (
            <li key={href} className="bg-carbon">
              <Link
                href={href}
                className="group flex h-full min-h-40 flex-col justify-between gap-6 p-6 transition-colors hover:bg-graphite/60 md:p-8"
              >
                <Icon aria-hidden="true" className="size-8 text-helios-yellow" />
                <span>
                  <span className="flex items-center gap-2 font-display text-3xl font-extrabold italic uppercase leading-none">
                    {label}
                    <ArrowRight aria-hidden="true" className="size-6 transition-transform motion-safe:group-hover:translate-x-1" />
                  </span>
                  <span className="mt-2 block text-sm text-steel">{sub}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* ── Finance teaser ───────────────────────────────────── */}
      <section aria-labelledby="finance-title" className="mx-auto max-w-7xl px-4 py-16 md:px-6 md:py-20">
        <HudFrame className="grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-center md:p-10">
          <SectionHeading eyebrow="Finance" title={<span id="finance-title">Plan your purchase</span>}>
            <p>
              Compare pay-in-full, loan and EMI options, then work out a monthly figure with the EMI calculator. Every figure is
              indicative only; final rates and approval depend on the lender.
            </p>
          </SectionHeading>
          <div className="flex md:justify-end">
            <Button asChild size="lg">
              <Link href="/finance">Explore finance</Link>
            </Button>
          </div>
        </HudFrame>
      </section>

      {/* ── FAQs ─────────────────────────────────────────────── */}
      <section aria-labelledby="faq-title" className="mx-auto max-w-3xl px-4 pb-20 md:px-6">
        <SectionHeading eyebrow="Help" title={<span id="faq-title">Questions</span>} />
        <div className="mt-8 divide-y divide-graphite border-y border-graphite">
          {faqs.map((f) => (
            <details key={f.slug} className="group py-1">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-display text-xl font-semibold uppercase tracking-[0.04em] marker:hidden [&::-webkit-details-marker]:hidden">
                {f.question}
                <span aria-hidden="true" className="text-2xl text-helios-yellow transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="pb-5 text-steel">
                {f.answer}
              </p>
            </details>
          ))}
        </div>
        <p className="mt-6">
          <Button asChild variant="link">
            <Link href="/faq">All FAQs</Link>
          </Button>
        </p>
      </section>
    </>
  );
}

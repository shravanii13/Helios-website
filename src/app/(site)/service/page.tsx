import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { ComingSoon, HudFrame, SectionHeading } from "@/components/brand/brand";
import { ServiceFlow } from "@/components/booking/service-flow";
import { db } from "@/lib/db";
import { ACCEPT, UPLOAD_RULES } from "@/lib/storage/uploads";

export const metadata: Metadata = {
  title: "Book a service",
  description: "Book Helios service at Helios Workshop: choose services, see an estimate, add photos and pick a slot.",
};

async function getServiceData() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  const [services, locations, variants] = await Promise.all([
    db.serviceType.findMany({ where: { active: true, slug: { not: "warranty-repair" } }, orderBy: { sort: "asc" } }),
    db.location.findMany({ where: { active: true, resources: { some: { kind: "SERVICE_BAY", active: true } } }, select: { id: true, name: true, address: true }, orderBy: { name: "asc" } }),
    db.variant.findMany({ where: { active: true }, select: { slug: true, name: true }, orderBy: { sort: "asc" } }),
  ]);
  return { services, locations, variants };
}

export default async function ServicePage() {
  const { services, locations, variants } = await getServiceData();
  return (
    <div className="mx-auto grid max-w-7xl gap-12 px-4 pb-20 pt-10 md:px-6 md:pt-14 lg:grid-cols-[1fr_20rem]">
      <div>
        <SectionHeading as="h1" eyebrow="Service & warranty" title="Book a service" className="mb-10">
          <p>Choose what you need, see an estimate, and pick a workshop slot.</p>
        </SectionHeading>
        {services.length === 0 ? (
          <ComingSoon>
            <p>Service booking opens once the team publishes its service list. For help now, use the <Link href="/contact" className="underline decoration-helios-yellow underline-offset-4">contact page</Link>.</p>
          </ComingSoon>
        ) : (
        <Suspense fallback={<p className="hud-label text-steel">Loading booking form…</p>}>
          <ServiceFlow
            services={services.map(({ slug, name, description, durationMinutes, pricePaise, warrantyEligible }) => ({ slug, name, description, durationMinutes, pricePaise, warrantyEligible }))}
            locations={locations}
            variants={variants}
            accept={ACCEPT.SERVICE_PHOTO}
            uploadHint={UPLOAD_RULES.SERVICE_PHOTO.label}
          />
        </Suspense>
        )}
      </div>
      <aside className="lg:pt-24">
        <HudFrame className="space-y-3 text-sm lg:sticky lg:top-24">
          <h2 className="text-2xl">Think it&rsquo;s a fault?</h2>
          <p className="text-steel">If a covered part has failed, a warranty claim may be the better route. Approved claims get warranty service slots.</p>
          <ul className="space-y-1">
            <li>
              <Link href="/warranty" className="underline decoration-helios-yellow underline-offset-4">
                What&rsquo;s covered
              </Link>
            </li>
            <li>
              <Link href="/warranty/claim" className="underline decoration-helios-yellow underline-offset-4">
                Raise a claim
              </Link>
            </li>
          </ul>
        </HudFrame>
      </aside>
    </div>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { ClipboardCheck, HardHat, IdCard, Route, Timer, Users } from "lucide-react";
import { HudFrame, SectionHeading } from "@/components/brand/brand";
import { TestRideFlow } from "@/components/booking/test-ride-flow";
import { db } from "@/lib/db";
import { getVariantSummaries } from "@/lib/catalogue/queries";

export const metadata: Metadata = {
  title: "Book a test ride",
  description: "Book a supervised Helios test ride at Helios Workshop, Bengaluru: pick a variant, date and time.",
};

async function getTestRideLocations() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db.location.findMany({
    where: { active: true, resources: { some: { kind: "TEST_RIDE", active: true } } },
    select: { id: true, name: true, address: true, testRideMinutes: true, rideMinutesConfirmed: true },
    orderBy: { name: "asc" },
  });
}

export default async function TestRidePage() {
  const [variants, locations] = await Promise.all([getVariantSummaries(), getTestRideLocations()]);
  const minutes = locations[0]?.rideMinutesConfirmed ? locations[0].testRideMinutes : null;
  const expect = [
    { Icon: Route, text: "A supervised track at the workshop." },
    { Icon: HardHat, text: "Helmet and safety gear are provided." },
    { Icon: IdCard, text: "We check your driving licence on arrival." },
    { Icon: Users, text: "A safety briefing before you ride." },
    { Icon: ClipboardCheck, text: "You sign a waiver on site." },
    { Icon: Timer, text: minutes ? `The ride lasts about ${minutes} minutes.` : "Ride length to be confirmed." },
  ];

  return (
    <div className="mx-auto grid max-w-7xl gap-12 px-4 pb-20 pt-10 md:px-6 md:pt-14 lg:grid-cols-[1fr_22rem]">
      <div>
        <SectionHeading as="h1" eyebrow="Test ride" title="Book a test ride" className="mb-10">
          <p>Riders must be 18 or over with a valid driving licence. Booking takes about two minutes.</p>
        </SectionHeading>
        <Suspense fallback={<p className="hud-label text-steel">Loading booking form…</p>}>
          <TestRideFlow
            variants={variants.map(({ slug, name, tagline }) => ({ slug, name, tagline }))}
            locations={locations.map(({ id, name, address }) => ({ id, name, address }))}
          />
        </Suspense>
      </div>

      <aside aria-labelledby="expect-title" className="lg:pt-24">
        <HudFrame className="space-y-4 lg:sticky lg:top-24">
          <h2 id="expect-title" className="text-2xl">
            What to expect
          </h2>
          <ul className="space-y-3">
            {expect.map(({ Icon, text }) => (
              <li key={text} className="flex gap-3 text-sm">
                <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-helios-yellow" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-steel">We&rsquo;ll confirm your slot with you.</p>
        </HudFrame>
      </aside>
    </div>
  );
}

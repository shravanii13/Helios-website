import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Check } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/field";
import { HudFrame, SectionHeading } from "@/components/brand/brand";
import { ManageBooking } from "@/components/booking/manage-booking";
import { bookingFromToken, isChangeable, SERVICE_FLOW } from "@/lib/booking/service";
import { claimUrl } from "@/lib/warranty-claims";
import { formatIST } from "@/lib/booking/time";
import { formatINR } from "@/lib/money";

export const metadata: Metadata = { title: "Your booking", robots: { index: false, follow: false } };

const KIND = { TEST_RIDE: "Test ride", SERVICE: "Service appointment", WARRANTY: "Warranty service" } as const;
const STATUS_LABEL: Record<string, string> = { BOOKED: "Booked", CHECKED_IN: "Checked in", IN_SERVICE: "In service", READY: "Ready", COMPLETED: "Completed", CANCELLED: "Cancelled", NO_SHOW: "Missed" };

export default function BookingPage(props: PageProps<"/booking/[token]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <Suspense fallback={<p className="hud-label text-steel">Loading your booking…</p>}>
        <BookingDetails {...props} />
      </Suspense>
    </div>
  );
}

async function BookingDetails({ params, searchParams }: PageProps<"/booking/[token]">) {
  await connection(); // per-request: reads the clock and private data, never prerendered
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const b = await bookingFromToken(token);

  if (!b) {
    return (
      <>
        <SectionHeading as="h1" eyebrow="Booking" title="Link expired" />
        <p className="mt-6 max-w-prose text-steel">
          This link has expired or was replaced by a newer one (for example after a reschedule). Use the link in your most recent email, or contact us and quote your booking reference.
        </p>
        <Button asChild className="mt-8">
          <Link href="/contact">Contact us</Link>
        </Button>
      </>
    );
  }

  const types = b.serviceTypes.map((s) => s.serviceType);
  const flow = b.kind === "TEST_RIDE" ? (["BOOKED", "COMPLETED"] as const) : SERVICE_FLOW;
  const reached = new Set(b.events.map((e) => e.status));
  const changeable = isChangeable(b);
  const durationMins = Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000);
  const claimPath = b.claim ? new URL(claimUrl(b.claim)).pathname : null;

  return (
    <>
      <SectionHeading as="h1" eyebrow={`${KIND[b.kind]} · ${b.ref}`} title={b.status === "CANCELLED" ? "Booking cancelled" : "Your booking"} />

      <div className="mt-6 space-y-3" aria-live="polite">
        {sp.new && <FormAlert kind="success" title="You're booked">We&rsquo;ve emailed the details and a calendar invite to {b.email}. Keep this page&rsquo;s link: it&rsquo;s how you change or cancel.</FormAlert>}
        {sp.moved && <FormAlert kind="success" title="Booking moved">The new time is below. We&rsquo;ve emailed an updated calendar invite; older links no longer work.</FormAlert>}
        {sp.cancelled && <FormAlert kind="success" title="Booking cancelled">Your slot has been released. We&rsquo;ve emailed a confirmation.</FormAlert>}
      </div>

      <HudFrame className="mt-8">
        <dl className="divide-y divide-graphite text-sm">
          <Row k="Status" v={STATUS_LABEL[b.status] ?? b.status} />
          <Row k="When" v={`${formatIST(b.startsAt, "EEEE d MMMM yyyy, h:mm a")} – ${formatIST(b.endsAt, "h:mm a")} IST`} />
          <Row k="Where" v={`${b.location.name}, ${b.location.address}`} />
          {b.variant && <Row k="Variant" v={b.variant.name} />}
          {types.length > 0 && <Row k="Services" v={types.map((t) => t.name).join(", ")} />}
          {b.kind === "SERVICE" && (
            <Row
              k="Estimate"
              v={`About ${Math.round((durationMins / 60) * 10) / 10} h · ${types.some((t) => t.pricePaise === null) ? "Price on inspection" : formatINR(types.reduce((n, t) => n + (t.pricePaise ?? 0), 0))} (indicative)`}
            />
          )}
          {b.vin && <Row k="VIN" v={b.vin} />}
          <Row k="Name" v={`${b.name} · ${b.phone}`} />
        </dl>
      </HudFrame>

      {b.status !== "CANCELLED" && (
        <section aria-labelledby="progress-h" className="mt-10">
          <h2 id="progress-h" className="text-2xl">
            Progress
          </h2>
          <ol className="mt-4 flex flex-wrap gap-2">
            {flow.map((s) => {
              const done = reached.has(s) || s === b.status;
              return (
                <li key={s} className={cn("inline-flex min-h-10 items-center gap-2 border px-3 text-sm", done ? "border-helios-yellow text-bone" : "border-graphite text-steel")}>
                  {done && <Check aria-hidden="true" className="size-4 text-helios-yellow" />}
                  {STATUS_LABEL[s]}
                  <span className="sr-only">{done ? "(done)" : "(not yet)"}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {claimPath && (
        <p className="mt-8 text-sm">
          This is warranty work for claim {b.claim!.ref}.{" "}
          <Link href={claimPath} className="underline decoration-helios-yellow underline-offset-4">
            View the claim
          </Link>
        </p>
      )}

      {changeable && (
        <section aria-label="Change booking" className="mt-10">
          <ManageBooking token={token} query={{ kind: b.kind, location: b.locationId }} />
        </section>
      )}
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 py-3">
      <dt className="text-steel">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

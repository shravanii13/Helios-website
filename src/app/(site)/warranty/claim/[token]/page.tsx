import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Check, X } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/field";
import { HudFrame, SectionHeading } from "@/components/brand/brand";
import { ClaimSlot } from "@/components/warranty/claim-slot";
import { db } from "@/lib/db";
import { manageUrl } from "@/lib/booking/service";
import { formatIST } from "@/lib/booking/time";
import { COMPONENT_LABEL } from "@/lib/warranty";
import { claimFromToken } from "@/lib/warranty-claims";

export const metadata: Metadata = { title: "Your warranty claim", robots: { index: false, follow: false } };

const STEPS = [
  ["SUBMITTED", "Submitted"],
  ["UNDER_REVIEW", "Under review"],
  ["DECISION", "Approved / rejected"],
  ["SERVICE_SCHEDULED", "Service scheduled"],
  ["RESOLVED", "Resolved"],
] as const;

export default function ClaimTokenPage(props: PageProps<"/warranty/claim/[token]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <Suspense fallback={<p className="hud-label text-steel">Loading your claim…</p>}>
        <ClaimDetails {...props} />
      </Suspense>
    </div>
  );
}

async function ClaimDetails({ params, searchParams }: PageProps<"/warranty/claim/[token]">) {
  await connection(); // per-request: reads the clock and private data, never prerendered
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const c = await claimFromToken(token);
  if (!c) {
    return (
      <>
        <SectionHeading as="h1" eyebrow="Warranty claim" title="Link expired" />
        <p className="mt-6 max-w-prose text-steel">This link has expired or was replaced. Use the link in your latest email, or contact us with your claim reference.</p>
        <Button asChild className="mt-8">
          <Link href="/contact">Contact us</Link>
        </Button>
      </>
    );
  }

  const reached = new Set<string>(c.events.map((e) => e.status));
  if (reached.has("APPROVED") || reached.has("REJECTED")) reached.add("DECISION");
  const locations =
    c.status === "APPROVED"
      ? await db.location.findMany({ where: { active: true, resources: { some: { kind: "SERVICE_BAY", active: true } } }, select: { id: true, name: true } })
      : [];

  return (
    <>
      <SectionHeading as="h1" eyebrow={`Warranty claim · ${c.ref}`} title={COMPONENT_LABEL[c.component] ?? c.component} />
      <div className="mt-6" aria-live="polite">
        {sp.new && <FormAlert kind="success" title="Claim submitted">We&rsquo;ve emailed you this page&rsquo;s link. We&rsquo;ll email again at each step.</FormAlert>}
      </div>

      <ol className="mt-8 grid gap-2 sm:grid-cols-5" aria-label="Claim progress">
        {STEPS.map(([key, label]) => {
          const done = reached.has(key);
          const rejected = key === "DECISION" && c.status === "REJECTED";
          return (
            <li key={key} className={cn("flex min-h-14 items-center gap-2 border px-3 py-2 text-sm", rejected ? "border-gt-red-bright text-gt-red-bright" : done ? "border-helios-yellow" : "border-graphite text-steel")}>
              {rejected ? <X aria-hidden="true" className="size-4 shrink-0" /> : done && <Check aria-hidden="true" className="size-4 shrink-0 text-helios-yellow" />}
              {rejected ? "Rejected" : key === "DECISION" && c.status !== "REJECTED" && done ? "Approved" : label}
              <span className="sr-only">{done ? "(done)" : "(not yet)"}</span>
            </li>
          );
        })}
      </ol>

      {c.status === "REJECTED" && c.rejectReason && (
        <div className="mt-6">
          <FormAlert kind="error" title="Why this claim wasn't approved">
            {c.rejectReason} If you think we&rsquo;ve got it wrong, reply to the email and tell us why.
          </FormAlert>
        </div>
      )}

      <HudFrame className="mt-8">
        <dl className="divide-y divide-graphite text-sm">
          <Row k="Vehicle" v={`${c.vehicle.vin} · ${c.vehicle.variant.name}`} />
          <Row k="Submitted" v={formatIST(c.createdAt, "d MMMM yyyy")} />
          <Row k="Description" v={c.description} />
          {(c.odometerKm !== null || c.hours !== null) && <Row k="Usage" v={[c.odometerKm !== null && `${c.odometerKm} km`, c.hours !== null && `${c.hours} h`].filter(Boolean).join(" · ")} />}
          <Row k="Attachments" v={c.uploads.length ? `${c.uploads.length} file(s)` : "None"} />
        </dl>
      </HudFrame>

      {c.status === "APPROVED" && (
        <section aria-labelledby="slot-h" className="mt-10 space-y-4">
          <h2 id="slot-h" className="text-3xl">
            Book your warranty service
          </h2>
          <p className="text-sm text-steel">Your claim is approved. Choose a workshop slot; the work is marked as warranty service.</p>
          <ClaimSlot token={token} locations={locations} />
        </section>
      )}

      {c.booking && c.booking.status !== "CANCELLED" && (
        <section className="mt-10 space-y-3">
          <h2 className="text-3xl">Warranty service</h2>
          <p>
            {c.booking.ref}: {formatIST(c.booking.startsAt, "EEEE d MMMM yyyy, h:mm a")} IST
          </p>
          <Button asChild variant="outline">
            <Link href={new URL(manageUrl(c.booking)).pathname}>View or change the booking</Link>
          </Button>
        </section>
      )}
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 py-3">
      <dt className="text-steel">{k}</dt>
      <dd className="whitespace-pre-line break-words">{v}</dd>
    </div>
  );
}

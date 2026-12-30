import type { Metadata } from "next";
import Link from "next/link";
import { cacheLife, cacheTag } from "next/cache";
import { ArrowRight, FileCheck2, Search, Wrench } from "lucide-react";
import content from "@data/content.json";
import { HudFrame, SectionHeading } from "@/components/brand/brand";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Warranty",
  description: "What the Helios warranty covers, for how long and what's excluded. Register your vehicle, check your cover and raise a claim.",
};

async function getTerms() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db.warrantyTerm.findMany({ orderBy: { component: "asc" } });
}

const ORDER = ["BATTERY_PACK", "MOTOR", "CONTROLLER", "CHASSIS", "ELECTRICS", "OTHER"];

export default async function WarrantyPage() {
  const terms = (await getTerms()).sort((a, b) => ORDER.indexOf(a.component) - ORDER.indexOf(b.component));
  const anyTbc = terms.some((t) => t.months === null || !t.coverage);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Service & warranty" title="Warranty">
        <p>Cover starts on your purchase date and is listed per component below. Register your Helios so we can check your cover in seconds.</p>
      </SectionHeading>

      <ul className="mt-10 grid gap-px bg-graphite sm:grid-cols-3">
        {[
          { href: "/warranty/register", label: "Register your vehicle", sub: "VIN, purchase date and invoice", Icon: FileCheck2 },
          { href: "/warranty/status", label: "Check your cover", sub: "VIN and registered phone", Icon: Search },
          { href: "/warranty/claim", label: "Raise a claim", sub: "Describe the fault, add photos", Icon: Wrench },
        ].map(({ href, label, sub, Icon }) => (
          <li key={href} className="bg-carbon">
            <Link href={href} className="group flex h-full flex-col gap-3 p-6 hover:bg-graphite/60">
              <Icon aria-hidden="true" className="size-6 text-helios-yellow" />
              <span className="flex items-center gap-2 font-display text-2xl font-extrabold italic uppercase">
                {label} <ArrowRight aria-hidden="true" className="size-5 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
              </span>
              <span className="text-sm text-steel">{sub}</span>
            </Link>
          </li>
        ))}
      </ul>

      <section aria-labelledby="cover-h" className="mt-14">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="cover-h" className="text-4xl">
            What&rsquo;s covered
          </h2>
          {anyTbc && <p className="text-sm text-steel">Warranty terms are to be confirmed. The team will publish them before any sale.</p>}
        </div>
        <ul className="mt-6 grid gap-4 md:grid-cols-2">
          {terms.map((t) => (
            <li key={t.id}>
              <HudFrame className="h-full space-y-3">
                <h3 className="text-2xl">{t.title}</h3>
                <p className="font-hud text-lg">
                  {t.months ? `${t.months} months` : "Duration to be confirmed"}
                  {(t.hourLimit || t.kmLimit) && (
                    <span className="text-sm text-steel">
                      {" "}
                      or {[t.hourLimit && `${t.hourLimit} hours`, t.kmLimit && `${t.kmLimit.toLocaleString("en-IN")} km`].filter(Boolean).join(" / ")}, whichever comes first
                    </span>
                  )}
                </p>
                <p className="text-sm">{t.coverage || "What's covered: to be confirmed."}</p>
                {t.exclusions.length > 0 && (
                  <div>
                    <p className="hud-label text-steel">Not covered</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-steel">
                      {t.exclusions.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </HudFrame>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-prose text-sm text-steel">
          {content.warrantyClaimProcess}
        </p>
      </section>
    </div>
  );
}

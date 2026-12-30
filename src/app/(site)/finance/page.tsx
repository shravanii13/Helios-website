import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HudFrame, SectionHeading } from "@/components/brand/brand";
import { EmiCalculator, INDICATIVE } from "@/components/finance/emi-calculator";
import { FinanceCallback } from "@/components/finance/finance-callback";
import { getFinanceOptions, getVariantsFull, type FinanceOptionView } from "@/lib/catalogue/queries";
import { configToParams, configTotal, formatRate, parseConfig } from "@/lib/configurator";
import { hasRates } from "@/lib/finance/calculator";
import { formatINR } from "@/lib/money";

export const metadata: Metadata = {
  title: "Finance",
  description: "Ways to pay for a Helios: pay in full, a vehicle loan or EMI. Work out an indicative monthly instalment and ask the team to call you back.",
};

const KIND_LABEL: Record<FinanceOptionView["kind"], string> = { LOAN: "Loan", EMI: "EMI", PAY_IN_FULL: "Pay in full", OTHER: "Other" };

export default async function FinancePage({ searchParams }: PageProps<"/finance">) {
  const options = await getFinanceOptions();
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Buying a Helios" title="Finance">
        <p>Pay in full, or spread the cost. Compare the options, work out an indicative monthly instalment for your build, and ask us to call you back.</p>
      </SectionHeading>
      <p className="mt-4 border-l-4 border-helios-yellow bg-carbon p-3 text-sm font-semibold">{INDICATIVE}</p>

      <section aria-labelledby="options-h" className="mt-12">
        <h2 id="options-h" className="text-4xl">
          Your options
        </h2>
        {options.length === 0 ? (
          <p className="mt-4 text-steel">Finance options will be listed here once the team publishes them.</p>
        ) : (
          <ul className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {options.map((o) => (
              <li key={o.slug}>
                <OptionCard o={o} />
              </li>
            ))}
          </ul>
        )}
        <p className="mt-6 text-sm text-steel">Documents are listed so you know what to have ready. We never collect them on this website; the lender asks for them directly.</p>
      </section>

      <section aria-labelledby="calc-h" className="mt-16">
        <h2 id="calc-h" className="text-4xl">
          EMI calculator
        </h2>
        <Suspense fallback={<p className="hud-label mt-6 text-steel">Loading calculator…</p>}>
          <Calculator searchParams={searchParams} options={options} />
        </Suspense>
      </section>
    </div>
  );
}

function OptionCard({ o }: { o: FinanceOptionView }) {
  const rated = hasRates(o);
  const credit = o.kind === "LOAN" || o.kind === "EMI";
  return (
    <HudFrame className="flex h-full flex-col gap-4">
      <div>
        <p className="hud-label text-steel">{KIND_LABEL[o.kind]}</p>
        <h3 className="mt-1 font-display text-2xl font-extrabold italic uppercase">{o.name}</h3>
      </div>
      {o.summary && <p className="text-sm">{o.summary}</p>}
      {credit && !rated && <p className="text-sm">Interest rate, tenure and down payment: to be confirmed.</p>}
      {rated && (
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <dt className="text-steel">Rate (p.a.)</dt>
            <dd className="font-hud">
              {formatRate(o.rateMinBps!)}–{formatRate(o.rateMaxBps!)}
            </dd>
          </div>
          <div>
            <dt className="text-steel">Tenure</dt>
            <dd className="font-hud">
              {Math.min(...o.tenuresMonths)}–{Math.max(...o.tenuresMonths)} months
            </dd>
          </div>
          <div>
            <dt className="text-steel">Minimum down</dt>
            <dd className="font-hud">{o.minDownPct ?? 0}%</dd>
          </div>
        </dl>
      )}
      {[
        ["Who it’s for", o.eligibility],
        ["Documents usually needed", o.documents],
      ].map(([title, items]) =>
        (items as string[]).length > 0 || credit ? (
          <div key={title as string}>
            <h4 className="hud-label text-steel">{title as string}</h4>
            {(items as string[]).length > 0 ? (
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                {(items as string[]).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-steel">To be confirmed.</p>
            )}
          </div>
        ) : null,
      )}
      {credit && (
        <div className="mt-auto text-sm">
          <h4 className="hud-label text-steel">Partners</h4>
          {o.confirmedPartners.length ? (
            <p className="mt-1">{o.confirmedPartners.join(", ")}</p>
          ) : (
            <p className="mt-1 text-steel">Lending partners will be named here once they&rsquo;ve confirmed.</p>
          )}
        </div>
      )}
    </HudFrame>
  );
}

async function Calculator({ searchParams, options }: { searchParams: PageProps<"/finance">["searchParams"]; options: FinanceOptionView[] }) {
  const sp = await searchParams;
  const params = new URLSearchParams();
  for (const k of ["v", "c", "a"]) if (typeof sp[k] === "string") params.set(k, sp[k] as string);
  const variants = await getVariantsFull();
  const cfg = parseConfig(params, variants);
  if (!cfg) return <p className="mt-6 text-steel">The calculator appears once the variants are published.</p>;

  const total = configTotal(cfg);
  const summary = `${[cfg.variant.name, cfg.livery?.name].filter(Boolean).join(", ")}${cfg.addons.length ? `, ${cfg.addons.map((a) => a.name).join(", ")}` : ""}${total !== null ? ` (${formatINR(total)})` : ", price to be confirmed"}`;
  const build = { v: cfg.variant.slug, c: cfg.livery?.slug ?? "", a: cfg.addons.map((a) => a.slug).join(","), summary };
  const rated = options.filter(hasRates).map((o) => ({ slug: o.slug, name: o.name, rateMinBps: o.rateMinBps!, rateMaxBps: o.rateMaxBps!, tenuresMonths: o.tenuresMonths, minDownPct: o.minDownPct }));
  const allOptions = options.map((o) => ({ slug: o.slug, name: o.name }));

  return (
    <div className="mt-6 space-y-6">
      <p className="text-sm text-steel">
        <Link href={`/vehicles/configure?${configToParams({ ...cfg, step: "summary" })}`} className="underline decoration-helios-yellow underline-offset-4">
          Change your build
        </Link>{" "}
        in the configurator to update the price.
      </p>
      {rated.length ? (
        <EmiCalculator options={rated} allOptions={allOptions} pricePaise={total} build={build} />
      ) : (
        <>
          <p className="text-steel">Interest rates are to be confirmed, so there is no EMI estimate yet. Leave your details and we&rsquo;ll call you back.</p>
          {allOptions.length > 0 && <FinanceCallback options={allOptions} defaultOption={allOptions[0].slug} build={build} />}
        </>
      )}
    </div>
  );
}

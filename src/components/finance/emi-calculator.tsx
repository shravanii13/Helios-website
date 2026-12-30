"use client";

import { useId, useMemo, useState } from "react";
import content from "@data/content.json";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import { formatRate } from "@/lib/configurator";
import { defaultScenario, MAX_PRICE_PAISE, quote, RATE_STEP_BPS, yearlySplit, type Scenario } from "@/lib/finance/calculator";
import { FinanceCallback } from "./finance-callback";

export type CalcOption = {
  slug: string;
  name: string;
  rateMinBps: number;
  rateMaxBps: number;
  tenuresMonths: number[];
  minDownPct: number | null;
};

export const INDICATIVE = content.emiDisclaimer;

const inputCls =
  "h-11 w-full rounded-sm border border-input bg-black/25 px-3 font-hud text-base tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";
const rangeCls = "h-11 w-full cursor-pointer accent-[var(--helios-yellow)]";

/**
 * EMI calculator (PROMPT.md §4.9). Price comes from the configurator; every
 * other input stays inside what the chosen option publishes (calculator.ts).
 */
export function EmiCalculator({
  options,
  allOptions,
  pricePaise: initialPrice,
  build,
}: {
  options: CalcOption[];
  allOptions: { slug: string; name: string }[];
  pricePaise: number | null;
  build: { v: string; c: string; a: string; summary: string };
}) {
  const [slug, setSlug] = useState(options[0].slug);
  const option = options.find((o) => o.slug === slug) ?? options[0];
  const [priceText, setPriceText] = useState(initialPrice !== null ? String(initialPrice / 100) : "");
  const pricePaise = Math.min(parseRupeesToPaise(priceText) ?? 0, MAX_PRICE_PAISE);
  const [raw, setRaw] = useState<Scenario>(() => defaultScenario(pricePaise, option));
  const [downText, setDownText] = useState<string | null>(null); // while typing in the ₹ box

  const q = useMemo(() => quote({ ...raw, pricePaise }, option), [raw, pricePaise, option]);
  const years = useMemo(() => yearlySplit(q.principalPaise, q.rateBps, q.months, q.emiPaise), [q]);
  const set = (patch: Partial<Scenario>) => setRaw((s) => ({ ...s, ...patch }));
  const id = useId();

  const switchOption = (next: string) => {
    const o = options.find((x) => x.slug === next)!;
    setSlug(next);
    setRaw(defaultScenario(pricePaise, o));
    setDownText(null);
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_minmax(0,26rem)]">
      <form className="space-y-6" onSubmit={(e) => e.preventDefault()} aria-labelledby={`${id}-h`}>
        <h3 id={`${id}-h`} className="sr-only">
          Calculator inputs
        </h3>
        {options.length > 1 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Finance option</legend>
            <div className="flex flex-wrap gap-2">
              {options.map((o) => (
                <label key={o.slug} className="flex min-h-11 cursor-pointer items-center gap-2 border border-graphite px-3 has-[:checked]:border-helios-yellow has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--focus)]">
                  <input type="radio" name="emi-option" value={o.slug} checked={o.slug === slug} onChange={() => switchOption(o.slug)} className="accent-[var(--helios-yellow)]" />
                  {o.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="space-y-2">
          <label htmlFor={`${id}-price`} className="text-sm font-medium">
            Vehicle price (₹)
          </label>
          <input id={`${id}-price`} className={inputCls} inputMode="numeric" value={priceText} aria-describedby={`${id}-price-hint`} onChange={(e) => setPriceText(e.target.value.replace(/[^\d]/g, "").slice(0, 9))} />
          <p id={`${id}-price-hint`} className="text-sm text-steel">
            From your build: {build.summary}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label htmlFor={`${id}-down`} className="text-sm font-medium">
              Down payment
            </label>
            <span className="text-sm text-steel">Minimum {option.minDownPct ?? 0}% ({formatINR(q.minDownPaise)})</span>
          </div>
          <input
            id={`${id}-down`}
            type="range"
            className={rangeCls}
            min={q.minDownPaise / 100}
            max={Math.max(q.pricePaise, q.minDownPaise) / 100}
            step={1000}
            value={q.downPaise / 100}
            aria-valuetext={formatINR(q.downPaise)}
            onChange={(e) => {
              set({ downPaise: Number(e.target.value) * 100 });
              setDownText(null);
            }}
          />
          <label htmlFor={`${id}-down-rs`} className="sr-only">
            Down payment in rupees
          </label>
          <input
            id={`${id}-down-rs`}
            className={inputCls}
            inputMode="numeric"
            value={downText ?? String(q.downPaise / 100)}
            onChange={(e) => {
              const t = e.target.value.replace(/[^\d]/g, "").slice(0, 9);
              setDownText(t);
              set({ downPaise: (Number(t) || 0) * 100 });
            }}
            onBlur={() => setDownText(null)}
          />
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor={`${id}-months`} className="text-sm font-medium">
              Tenure
            </label>
            <select id={`${id}-months`} className={inputCls} value={q.months} onChange={(e) => set({ months: Number(e.target.value) })}>
              {option.tenuresMonths.map((m) => (
                <option key={m} value={m}>
                  {m} months
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor={`${id}-rate`} className="text-sm font-medium">
                Interest rate: <span className="font-hud">{formatRate(q.rateBps)}</span> p.a.
              </label>
            </div>
            <input
              id={`${id}-rate`}
              type="range"
              className={rangeCls}
              min={option.rateMinBps / 100}
              max={option.rateMaxBps / 100}
              step={RATE_STEP_BPS / 100}
              value={q.rateBps / 100}
              aria-valuetext={`${formatRate(q.rateBps)} a year`}
              aria-describedby={`${id}-rate-hint`}
              onChange={(e) => set({ rateBps: Math.round(Number(e.target.value) * 100) })}
            />
            <p id={`${id}-rate-hint`} className="text-sm text-steel">
              Published range {formatRate(option.rateMinBps)} to {formatRate(option.rateMaxBps)}
            </p>
          </div>
        </div>
      </form>

      <section aria-labelledby={`${id}-out`} className="h-fit space-y-5 border border-graphite bg-carbon p-5">
        <h3 id={`${id}-out`} className="hud-label text-steel">
          Your estimate
        </h3>
        <div aria-live="polite" aria-atomic="true">
          <p className="font-display text-5xl font-extrabold italic" data-testid="emi">
            {formatINR(q.emiPaise)}
            <span className="text-xl"> / month</span>
          </p>
          <dl className="mt-4 space-y-1 text-sm">
            <Row label="Loan amount" value={formatINR(q.principalPaise)} testId="principal" />
            <Row label="Total interest" value={formatINR(q.totalInterestPaise)} testId="interest" />
            <Row label="Total payable" value={formatINR(q.totalPayablePaise)} testId="payable" />
            <Row label="Plus down payment" value={formatINR(q.downPaise)} />
          </dl>
        </div>
        <SplitChart principalPaise={q.principalPaise} interestPaise={q.totalInterestPaise} years={years} />
        <p className="text-sm font-semibold">{INDICATIVE}</p>
      </section>

      <div className="lg:col-span-2">
        <FinanceCallback options={allOptions} defaultOption={slug} build={build} scenario={{ down: q.downPaise, months: q.months, rate: q.rateBps }} />
      </div>
    </div>
  );
}

function Row({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-steel">{label}</dt>
      <dd className="font-hud tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

/** Principal vs interest: one bar for the whole loan, then year by year. A table carries the same numbers for screen readers. */
function SplitChart({ principalPaise, interestPaise, years }: { principalPaise: number; interestPaise: number; years: { year: number; principalPaise: number; interestPaise: number }[] }) {
  const total = principalPaise + interestPaise;
  if (!total) return null;
  const max = Math.max(...years.map((y) => y.principalPaise + y.interestPaise), 1);
  const pct = (n: number) => `${(n / total) * 100}%`;
  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 bg-helios-yellow" /> Principal {Math.round((principalPaise / total) * 100)}%
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 bg-gt-red-bright" /> Interest {Math.round((interestPaise / total) * 100)}%
        </span>
      </figcaption>
      <div aria-hidden="true" className="flex h-4 w-full overflow-hidden border border-graphite">
        <div className="bg-helios-yellow" style={{ width: pct(principalPaise) }} />
        <div className="bg-gt-red-bright" style={{ width: pct(interestPaise) }} />
      </div>
      {years.length > 1 && (
        <div aria-hidden="true" className="flex h-28 items-end gap-1.5">
          {years.map((y) => (
            <div key={y.year} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <div className="flex w-full flex-col justify-end" style={{ height: `${((y.principalPaise + y.interestPaise) / max) * 100}%` }}>
                <div className="bg-gt-red-bright" style={{ flexGrow: y.interestPaise }} />
                <div className="bg-helios-yellow" style={{ flexGrow: y.principalPaise }} />
              </div>
              <span className="font-hud text-xs text-steel">Y{y.year}</span>
            </div>
          ))}
        </div>
      )}
      <table className="sr-only">
        <caption>Principal and interest repaid each year</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Principal</th>
            <th scope="col">Interest</th>
          </tr>
        </thead>
        <tbody>
          {years.map((y) => (
            <tr key={y.year}>
              <th scope="row">{y.year}</th>
              <td>{formatINR(y.principalPaise)}</td>
              <td>{formatINR(y.interestPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

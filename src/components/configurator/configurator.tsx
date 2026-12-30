"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Check, Copy, Link2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { ComingSoon, Price } from "@/components/brand/brand";
import { INDICATIVE } from "@/components/finance/emi-calculator";

import { VehicleViewer } from "@/components/vehicle/vehicle-viewer";
import { VariantGallery } from "@/components/vehicle/variant-gallery";
import { SalesLeadDialog } from "./sales-lead-dialog";
import { STEPS, configToParams, configTotal, emiEstimate, formatRate, parseConfig, type Step } from "@/lib/configurator";
import { formatINR, formatLakh, formatPrice, gstNote } from "@/lib/money";
import type { FinanceOptionView, VariantFull } from "@/lib/catalogue/queries";
import type { VehicleViewerProps } from "@/components/vehicle/vehicle-viewer";

const STEP_LABEL: Record<Step, string> = { variant: "Variant", colour: "Colour", addons: "Add-ons", summary: "Summary" };

/**
 * Configurator (PROMPT.md §4.2): variant → colour/livery → add-ons → summary.
 * All state lives in the URL, so a build can be shared, and the 3D model
 * recolours live from the selected livery.
 */
export function Configurator({
  variants,
  finance,
  viewer,
}: {
  variants: VariantFull[];
  finance: FinanceOptionView[];
  viewer: Omit<VehicleViewerProps, "specGroups" | "variantSlug" | "materials" | "showParts">;
}) {
  const params = useSearchParams();
  const pathname = usePathname();
  const [copied, setCopied] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  const onModelError = useCallback(() => setModelFailed(true), []);
  // The URL seeds the state (shared links), then local state drives the UI so
  // choices apply instantly; the URL is kept in step with history.replaceState.
  const [query, setQuery] = useState(() => new URLSearchParams(params.toString()));

  const cfg = parseConfig(query, variants);
  if (!cfg) return <p>No variants are available yet.</p>;
  const { variant, livery, addons, step } = cfg;
  const total = configTotal(cfg);
  const emi = emiEstimate(total, finance);
  const stepIndex = STEPS.indexOf(step);

  // Switching variant keeps the same livery and add-ons where the new variant offers them.
  const update = (next: Partial<{ v: string; c: string; a: string[]; s: Step }>) => {
    const v = variants.find((x) => x.slug === (next.v ?? variant.slug)) ?? variant;
    const l = v.liveries.find((x) => x.slug === (next.c ?? livery?.slug)) ?? v.liveries[0] ?? null;
    const wanted = next.a ?? addons.map((x) => x.slug);
    const p = configToParams({ variant: v, livery: l, addons: v.addons.filter((x) => wanted.includes(x.slug)), step: next.s ?? step });
    setQuery(p);
    window.history.replaceState(null, "", `${pathname}?${p.toString()}`);
  };
  const goStep = (s: Step) => {
    update({ s });
    document.getElementById("cfg-step")?.focus({ preventScroll: false });
  };

  const shareUrl = () => {
    const p = configToParams({ variant, livery, addons, step: "summary" });
    return `${window.location.origin}${pathname}?${p.toString()}`;
  };
  const summaryText = `${[variant.name, livery?.name].filter(Boolean).join(", ")}${addons.length ? `, ${addons.map((a) => a.name).join(", ")}` : ""}`;

  return (
    <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-start">
      {/* Left: live 3D + running total */}
      <div className="space-y-4 lg:sticky lg:top-24">
        <VehicleViewer {...viewer} specGroups={variant.specGroups} variantSlug={variant.slug} materials={livery?.materials ?? {}} fallbackRender={variant.gallery[0]} onModelError={onModelError} />
        <div className="flex flex-wrap items-end justify-between gap-4 border border-graphite bg-carbon p-4">
          <div>
            <p className="hud-label text-steel">Your build</p>
            <p className="mt-1 text-sm">{summaryText}</p>
          </div>
          <div className="flex flex-col items-end text-right">
            <p className="hud-label text-steel">Total</p>
            <Price paise={total} size="md" className="justify-end" />
          </div>
        </div>
      </div>

      {/* Right: steps */}
      <div>
        <nav aria-label="Configurator steps">
          <ol className="grid grid-cols-4 gap-1">
            {STEPS.map((s, i) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => goStep(s)}
                  aria-current={s === step ? "step" : undefined}
                  className={cn(
                    "flex min-h-11 w-full flex-col items-start border-t-4 px-1 pt-2 text-left",
                    s === step ? "border-helios-yellow text-bone" : i < stepIndex ? "border-bone/60 text-bone/80" : "border-graphite text-steel",
                  )}
                >
                  <span className="hud-label text-[0.6rem]">Step {i + 1}</span>
                  <span className="font-display text-base font-semibold uppercase tracking-[0.06em] sm:text-lg">{STEP_LABEL[s]}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <section id="cfg-step" tabIndex={-1} aria-labelledby="cfg-step-title" className="mt-8 outline-none">
          <h2 id="cfg-step-title" className="text-4xl">
            {step === "variant" && "Choose a variant"}
            {step === "colour" && "Choose a colour"}
            {step === "addons" && "Add extras"}
            {step === "summary" && "Your build"}
          </h2>

          {step === "variant" && (
            <fieldset className="mt-6">
              <legend className="sr-only">Variant</legend>
              <div className="space-y-3">
                {variants.map((v) => (
                  <Choice key={v.slug} name="variant" checked={v.slug === variant.slug} onChange={() => update({ v: v.slug })}>
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-display text-2xl font-extrabold italic uppercase">{v.name}</span>
                      <span className="font-display text-xl font-extrabold italic">{v.basePricePaise === null ? "Price TBC" : formatLakh(v.basePricePaise)}
                        {v.basePricePaise !== null && gstNote(v.gstIncluded) && <span className="ml-2 font-sans text-xs font-normal not-italic text-steel">{gstNote(v.gstIncluded)}</span>}</span>
                    </span>
                    <span className="mt-1 block text-sm text-steel">{v.tagline}</span>
                    <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-hud text-xs text-steel">
                      {v.headline.map((h) => (
                        <span key={h.key}>
                          {h.label}: <span className="text-bone">{h.value ? `${h.value} ${h.unit ?? ""}` : "TBC"}</span>
                        </span>
                      ))}
                    </span>
                  </Choice>
                ))}
              </div>
            </fieldset>
          )}

          {step === "colour" && !livery && <ComingSoon className="mt-6">Colour options for {variant.name} haven&rsquo;t been published yet. You can carry on with your build.</ComingSoon>}

          {step === "colour" && livery && (
            <fieldset className="mt-6">
              <legend className="sr-only">Colour / livery for {variant.name}</legend>
              {!viewer.modelPath ? (
                <p className="mb-3 text-sm text-steel">Colour changes will show on the 3D model once it&rsquo;s added.</p>
              ) : modelFailed ? (
                <p className="mb-3 text-sm text-steel">The 3D model didn&rsquo;t load, so colour changes can&rsquo;t be shown right now.</p>
              ) : (
                <p className="mb-3 text-sm text-steel lg:hidden">Tap &ldquo;Load 3D model&rdquo; above to see the colour on the vehicle.</p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {variant.liveries.map((l) => (
                  <Choice key={l.slug} name="livery" checked={l.slug === livery.slug} onChange={() => update({ c: l.slug })}>
                    <span className="flex items-center gap-3">
                      <span aria-hidden="true" className="size-10 shrink-0 -skew-x-12 border border-bone/40" style={{ background: l.swatchHex }} />
                      <span>
                        <span className="block font-semibold">{l.name}</span>
                        <span className="block text-sm text-steel">{l.pricePaise === 0 ? "Included" : l.pricePaise === null ? "Price TBC" : `+ ${formatINR(l.pricePaise)}`}</span>
                      </span>
                    </span>
                  </Choice>
                ))}
              </div>
            </fieldset>
          )}

          {step === "addons" && variant.addons.length === 0 && <ComingSoon className="mt-6">Add-ons for {variant.name} haven&rsquo;t been published yet.</ComingSoon>}

          {step === "addons" && variant.addons.length > 0 && (
            <fieldset className="mt-6">
              <legend className="sr-only">Add-ons for {variant.name}</legend>
                              <div className="space-y-3">
                  {variant.addons.map((a) => {
                    const on = addons.some((x) => x.slug === a.slug);
                    return (
                      <Choice
                        key={a.slug}
                        type="checkbox"
                        name="addon"
                        checked={on}
                        onChange={() => update({ a: on ? addons.filter((x) => x.slug !== a.slug).map((x) => x.slug) : [...addons.map((x) => x.slug), a.slug] })}
                      >
                        <span className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-semibold">{a.name}</span>
                          <span className="font-hud text-sm">{a.pricePaise === null ? "Price TBC" : `+ ${formatINR(a.pricePaise)}`}</span>
                        </span>
                        <span className="mt-1 block text-sm text-steel">{a.description}</span>
                      </Choice>
                    );
                  })}
                </div>
            </fieldset>
          )}

          {step === "summary" && (
            <div className="mt-6 space-y-6">
              <VariantGallery key={variant.slug} name={variant.name} images={variant.gallery} />
              <dl className="divide-y divide-graphite border-y border-graphite text-sm">
                <Line label={variant.name} value={variant.basePricePaise === null ? "TBC" : [formatLakh(variant.basePricePaise), gstNote(variant.gstIncluded)].filter(Boolean).join(" ")} />
                <Line label={`Colour: ${livery?.name ?? "to be confirmed"}`} value={!livery ? "TBC" : livery.pricePaise === 0 ? "Included" : formatPrice(livery.pricePaise)} />
                {addons.map((a) => (
                  <Line key={a.slug} label={a.name} value={formatPrice(a.pricePaise)} />
                ))}
                <div className="flex items-baseline justify-between gap-4 py-4">
                  <dt className="hud-label text-bone">Total</dt>
                  <dd>
                    <Price paise={total} size="lg" />
                  </dd>
                </div>
              </dl>

              {emi ? (
                <div className="border-l-4 border-helios-yellow bg-carbon p-4">
                  <p className="hud-label text-steel">Estimated EMI</p>
                  <p className="mt-1 font-display text-4xl font-extrabold italic">
                    {formatINR(emi.emiPaise)}
                    <span className="text-xl"> / month</span>
                  </p>
                  <p className="mt-2 text-sm text-steel">
                    Assumes {emi.downPct}% down ({formatINR(total! - emi.principalPaise)}), {emi.months} months at {formatRate(emi.rateBps)} p.a.
                    with {emi.option.name}.
                  </p>
                  <p className="mt-2 text-sm font-semibold">{INDICATIVE}</p>
                </div>
              ) : (
                <p className="text-sm text-steel">EMI: to be confirmed. An estimate appears here once loan or EMI rates are published.</p>
              )}

              <div className="flex flex-wrap gap-4">
                <Button asChild size="lg">
                  <Link href={`/test-ride?variant=${variant.slug}`}>Book a test ride</Link>
                </Button>
                <SalesLeadDialog v={variant.slug} c={livery?.slug ?? ""} a={addons.map((x) => x.slug).join(",")} summary={summaryText} />
                <Button asChild size="lg" variant="outline">
                  <Link href={`/finance?${configToParams({ variant, livery, addons })}#calc-h`}>Explore finance</Link>
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-sm">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await navigator.clipboard.writeText(shareUrl());
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2500);
                  }}
                >
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} Copy share link
                </Button>
                <span role="status" className="text-steel">
                  {copied ? "Link copied." : (
                    <span className="inline-flex items-center gap-1">
                      <Link2 aria-hidden="true" className="size-4" /> This page&rsquo;s address always matches your build.
                    </span>
                  )}
                </span>
              </div>
            </div>
          )}

          <div className="mt-8 flex justify-between gap-4 border-t border-graphite pt-6">
            {stepIndex > 0 ? (
              <Button type="button" variant="ghost" onClick={() => goStep(STEPS[stepIndex - 1])}>
                ← {STEP_LABEL[STEPS[stepIndex - 1]]}
              </Button>
            ) : (
              <span />
            )}
            {stepIndex < STEPS.length - 1 && (
              <Button type="button" onClick={() => goStep(STEPS[stepIndex + 1])}>
                Next: {STEP_LABEL[STEPS[stepIndex + 1]]}
              </Button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt>{label}</dt>
      <dd className="font-hud tabular-nums">{value}</dd>
    </div>
  );
}

/** A large, card-style radio or checkbox. The native input stays for keyboard + screen readers. */
function Choice({
  type = "radio",
  name,
  checked,
  onChange,
  children,
}: {
  type?: "radio" | "checkbox";
  name: string;
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer gap-3 border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]",
        checked ? "border-helios-yellow bg-helios-yellow/[0.06]" : "border-graphite bg-carbon hover:border-bone/50",
      )}
    >
      <input type={type} name={name} checked={checked} onChange={onChange} className="mt-1.5 size-5 shrink-0 accent-[var(--helios-yellow)]" />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

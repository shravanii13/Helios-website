/**
 * Configurator state, shared by the client UI and the server action.
 * The URL is the source of truth: ?v=<variant>&c=<livery>&a=<addon>,<addon>&s=<step>
 * so any configuration can be shared or bookmarked. Unknown or incompatible
 * values fall back to defaults instead of erroring.
 */
import { calculateEmi, principalAfterDownPayment } from "@/lib/finance/emi";

export const STEPS = ["variant", "colour", "addons", "summary"] as const;
export type Step = (typeof STEPS)[number];

type VariantLike = {
  slug: string;
  name: string;
  basePricePaise: number | null;
  priceConfirmed: boolean;
  liveries: { slug: string; name: string; pricePaise: number | null; materials: Record<string, string> }[];
  addons: { slug: string; name: string; pricePaise: number | null }[];
};

export type Config<V extends VariantLike = VariantLike> = {
  variant: V;
  /** null while the variant has no confirmed colours. */
  livery: V["liveries"][number] | null;
  addons: V["addons"][number][];
  step: Step;
};

type ParamsLike = { get(name: string): string | null };

export function parseConfig<V extends VariantLike>(params: ParamsLike, variants: V[]): Config<V> | null {
  if (!variants.length) return null;
  const variant = variants.find((v) => v.slug === params.get("v")) ?? variants[0];
  const livery = variant.liveries.find((l) => l.slug === params.get("c")) ?? variant.liveries[0] ?? null;
  const wanted = new Set((params.get("a") ?? "").split(",").filter(Boolean));
  const addons = variant.addons.filter((a) => wanted.has(a.slug));
  const s = params.get("s");
  const step = (STEPS as readonly string[]).includes(s ?? "") ? (s as Step) : "variant";
  return { variant, livery, addons, step };
}

export function configToParams(c: { variant: { slug: string }; livery: { slug: string } | null; addons: { slug: string }[]; step?: Step }) {
  const p = new URLSearchParams();
  p.set("v", c.variant.slug);
  if (c.livery) p.set("c", c.livery.slug);
  if (c.addons.length) p.set("a", c.addons.map((a) => a.slug).join(","));
  if (c.step && c.step !== "variant") p.set("s", c.step);
  return p;
}

/** Total in paise, or null when any price in it is still unknown. */
export function configTotal(c: Config): number | null {
  const parts = [c.variant.basePricePaise, ...(c.livery ? [c.livery.pricePaise] : []), ...c.addons.map((a) => a.pricePaise)];
  return parts.reduce<number | null>((n, p) => (n === null || p === null ? null : n + p), 0);
}

type FinanceLike = { slug: string; name: string; kind: string; rateMinBps: number | null; rateMaxBps: number | null; tenuresMonths: number[]; minDownPct: number | null };

/**
 * A single indicative EMI for the summary: the first loan/EMI option with a rate
 * range, at its minimum down payment, longest tenure and the middle of its rate
 * range (rounded to 0.25%). The assumptions are returned so the UI can show them.
 */
export function emiEstimate(totalPaise: number | null, options: FinanceLike[]) {
  if (totalPaise === null) return null;
  const opt = options.find((o) => (o.kind === "LOAN" || o.kind === "EMI") && o.rateMinBps !== null && o.rateMaxBps !== null && o.tenuresMonths.length);
  if (!opt) return null;
  const rateBps = Math.round((opt.rateMinBps! + opt.rateMaxBps!) / 2 / 25) * 25;
  const months = Math.max(...opt.tenuresMonths);
  const downPct = opt.minDownPct ?? 0;
  const principalPaise = principalAfterDownPayment(totalPaise, downPct);
  return { option: { slug: opt.slug, name: opt.name }, rateBps, months, downPct, principalPaise, ...calculateEmi({ principalPaise, annualRateBps: rateBps, months }) };
}

export function formatRate(bps: number) {
  return `${Number((bps / 100).toFixed(2))}%`;
}

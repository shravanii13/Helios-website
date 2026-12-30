"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { cn } from "cn";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { formatLakh, gstNote } from "@/lib/money";
import type { VariantFull } from "@/lib/catalogue/queries";

const fmt = (value: string | null, unit: string | null) => (value === null ? "TBC" : unit ? `${value} ${unit}` : value);

type Row = { key: string; label: string; cells: string[]; differs: boolean };

/**
 * Side-by-side compare for 2–3 variants (PROMPT.md §4.2). Rows whose values differ
 * between the selected variants are highlighted, and "Show only differences"
 * hides the rest. Values come from the same SpecItem rows as everywhere else.
 */
export function CompareTable({ variants }: { variants: VariantFull[] }) {
  const max = 3;
  const [selected, setSelected] = useState<string[]>(variants.slice(0, max).map((v) => v.slug));
  const [onlyDiff, setOnlyDiff] = useState(false);
  const diffId = useId();

  const chosen = variants.filter((v) => selected.includes(v.slug));

  const groups = useMemo(() => {
    const base = chosen[0];
    if (!base) return [];
    const pricing: Row = {
      key: "price",
      label: "Price from",
      cells: chosen.map((v) => (v.basePricePaise === null ? "TBC" : [formatLakh(v.basePricePaise), gstNote(v.gstIncluded)].filter(Boolean).join(" "))),
      differs: false,
    };
    const features: Row = {
      key: "features",
      label: "Included features",
      cells: chosen.map((v) => v.features.join(" · ") || "—"),
      differs: false,
    };
    const addons: Row = {
      key: "addons",
      label: "Available add-ons",
      cells: chosen.map((v) => v.addons.map((a) => a.name).join(" · ") || "—"),
      differs: false,
    };
    // A row nobody has a value for is left out.
    const overview = [pricing, ...(variants.some((v) => v.features.length) ? [features] : []), ...(variants.some((v) => v.addons.length) ? [addons] : [])];
    const out = [
      { key: "overview", title: "Overview", rows: overview },
      ...base.specGroups.map((g) => ({
        key: g.key,
        title: g.title,
        rows: g.items.map((item) => {
          const per = chosen.map((v) => v.specGroups.find((x) => x.key === g.key)?.items.find((i) => i.key === item.key));
          return {
            key: item.key,
            label: item.unit ? `${item.label}` : item.label,
            cells: per.map((s) => fmt(s?.value ?? null, s?.unit ?? null)),
            differs: false,
          } satisfies Row;
        }),
      })),
    ];
    for (const g of out) for (const r of g.rows) r.differs = new Set(r.cells).size > 1;
    return out;
  }, [chosen, variants]);

  const visible = groups.map((g) => ({ ...g, rows: onlyDiff ? g.rows.filter((r) => r.differs) : g.rows })).filter((g) => g.rows.length);
  const diffCount = groups.reduce((n, g) => n + g.rows.filter((r) => r.differs).length, 0);

  const toggle = (slug: string, on: boolean) =>
    setSelected((cur) => (on ? [...cur, slug].slice(-max) : cur.filter((s) => s !== slug)));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <fieldset>
          <legend className="hud-label mb-3 text-steel">Compare (pick 2 or 3)</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {variants.map((v) => {
              const isOn = selected.includes(v.slug);
              const lockOn = isOn && selected.length <= 2;
              const lockOff = !isOn && selected.length >= max;
              return (
                <div key={v.slug} className="flex items-center gap-2">
                  <Checkbox
                    id={`cmp-${v.slug}`}
                    checked={isOn}
                    disabled={lockOn || lockOff}
                    onCheckedChange={(c) => toggle(v.slug, c === true)}
                  />
                  <Label htmlFor={`cmp-${v.slug}`} className="text-sm">
                    {v.name}
                  </Label>
                </div>
              );
            })}
          </div>
        </fieldset>
        <div className="flex items-center gap-3">
          <Checkbox id={diffId} checked={onlyDiff} onCheckedChange={(c) => setOnlyDiff(c === true)} />
          <Label htmlFor={diffId} className="text-sm">
            Show only differences <span className="text-steel">({diffCount})</span>
          </Label>
        </div>
      </div>

      <div role="region" aria-label="Variant comparison" tabIndex={0} className="relative overflow-x-auto border border-graphite">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <caption className="sr-only">
            Specifications of {chosen.map((v) => v.name).join(", ")} side by side. Rows marked “differs” have different values.
          </caption>
          <thead>
            <tr className="bg-carbon">
              <th scope="col" className="sticky left-0 z-10 w-[34%] bg-carbon p-3 align-bottom">
                <span className="hud-label text-steel">Spec</span>
              </th>
              {chosen.map((v) => (
                <th key={v.slug} scope="col" className="p-3 align-bottom">
                  <span className="block font-display text-xl font-extrabold italic uppercase leading-tight">{v.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          {visible.map((g) => (
            <tbody key={g.key}>
              <tr>
                <th scope="rowgroup" colSpan={chosen.length + 1} className="border-t border-graphite bg-asphalt px-3 pb-2 pt-5">
                  <span className="hud-label text-helios-yellow">{g.title}</span>
                </th>
              </tr>
              {g.rows.map((r) => (
                <Fragment key={r.key}>
                  <tr className={cn("border-t border-graphite/70", r.differs && "bg-helios-yellow/[0.06]")}>
                    <th scope="row" className={cn("sticky left-0 z-10 bg-asphalt p-3 font-normal text-steel", r.differs && "border-l-2 border-helios-yellow bg-[#141209]")}>
                      {r.label}
                      {r.differs && <span className="sr-only"> (differs)</span>}
                    </th>
                    {r.cells.map((c, i) => (
                      <td key={i} className={cn("p-3 font-hud tabular-nums", c === "TBC" && "text-steel", r.differs && c !== "TBC" && "font-semibold text-bone")}>
                        {c}
                      </td>
                    ))}
                  </tr>
                </Fragment>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {variants.every((v) => v.specGroups.length === 0) && <p className="text-steel">Specifications are to be confirmed. They&rsquo;ll be listed here as the team publishes them.</p>}
      {onlyDiff && diffCount === 0 && <p className="text-steel">These variants have the same values on every published line.</p>}
    </div>
  );
}

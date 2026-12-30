import { cn } from "cn";
import type { SpecValue } from "@/lib/catalogue/queries";

/** A HUD-style stat: big number + unit, label underneath. "TBC" when unknown. */
export function SpecStat({ spec, className }: { spec: SpecValue; className?: string }) {
  return (
    <div className={cn("border-l-2 border-helios-yellow/70 pl-3", className)}>
      <p className="flex items-baseline gap-1 font-hud text-2xl font-semibold leading-none tabular-nums">
        {spec.value ?? <span className="text-steel">TBC</span>}
        {spec.value && spec.unit && <span className="text-sm font-normal text-steel">{spec.unit}</span>}
      </p>
      <p className="hud-label mt-1.5 text-[0.65rem] text-steel">
        {spec.label}
      </p>
    </div>
  );
}

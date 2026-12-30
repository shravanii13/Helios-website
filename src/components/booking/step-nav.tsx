"use client";

import { cn } from "cn";

/** Compact stepper used by the booking flows. Past steps are clickable; future ones aren't. */
export function StepNav({ steps, current, onGo, label }: { steps: string[]; current: number; onGo: (i: number) => void; label: string }) {
  return (
    <nav aria-label={label}>
      <ol className="flex gap-1">
        {steps.map((s, i) => (
          <li key={s} className="min-w-0 flex-1">
            <button
              type="button"
              disabled={i > current}
              onClick={() => onGo(i)}
              aria-current={i === current ? "step" : undefined}
              className={cn(
                "flex min-h-11 w-full flex-col items-start border-t-4 pt-2 text-left disabled:cursor-default",
                i === current ? "border-helios-yellow text-bone" : i < current ? "border-bone/60 text-bone/80 hover:text-bone" : "border-graphite text-steel",
              )}
            >
              <span className="hud-label text-[0.6rem]">{i + 1}</span>
              <span className="hidden truncate font-display text-sm font-semibold uppercase tracking-[0.06em] sm:block">{s}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-2 font-display text-sm font-semibold uppercase tracking-[0.06em] sm:hidden">
        Step {current + 1} of {steps.length}: {steps[current]}
      </p>
    </nav>
  );
}

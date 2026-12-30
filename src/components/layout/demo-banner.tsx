import Link from "next/link";
import { DEMO_MODE } from "@/lib/flags";

/** Slim banner on every page while DEMO_MODE is on (PROMPT.md §0). */
export function DemoBanner() {
  if (!DEMO_MODE) return null;
  return (
    <div className="relative border-b border-graphite bg-carbon text-bone" data-testid="demo-banner">
      <div aria-hidden="true" className="hazard-thin" />
      <p className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1.5 text-center text-xs">
        <span className="font-semibold uppercase tracking-widest text-helios-yellow">Concept demo</span>
        <span>
          No real sales or bookings.
          <span className="hidden sm:inline"> Payments run in test mode and emails go to a test inbox.</span>
        </span>
        {/* Always its own row on phones: wrapping that depends on font width would shift the page. */}
        <Link href="/faq#is-this-live" className="basis-full sm:basis-auto underline decoration-helios-yellow underline-offset-2 hover:decoration-2">
          What this means
        </Link>
      </p>
    </div>
  );
}

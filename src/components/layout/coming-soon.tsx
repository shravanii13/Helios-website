import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Hazard, HudFrame } from "@/components/brand/brand";

/**
 * Temporary page for routes that a later build phase fills in (see PLAN.md).
 * It keeps navigation working while the site is built phase by phase.
 * Every use of it should be gone by the end of Phase 8.
 */
export function comingSoonMetadata(title: string): Metadata {
  return { title, robots: { index: false, follow: true } };
}

export function ComingSoon({ title, phase, what }: { title: string; phase: number; what: string }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 md:px-6 md:py-24">
      <p className="hud-label text-helios-yellow">Under construction · build phase {phase}</p>
      <h1 className="mt-4 text-5xl md:text-7xl">{title}</h1>
      <HudFrame className="mt-10 space-y-3">
        <p className="text-lg">{what}</p>
        <p className="text-sm text-steel">This page is part of a later build phase and isn&rsquo;t live yet.</p>
      </HudFrame>
      <Hazard thin className="mt-10" />
      <div className="mt-10 flex flex-wrap gap-4">
        <Button asChild>
          <Link href="/">Back to start</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/contact">Contact the team</Link>
        </Button>
      </div>
    </div>
  );
}

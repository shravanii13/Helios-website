import Link from "next/link";
import { Box, Cog, Gauge, HardHat, Shirt, Wrench, Zap } from "lucide-react";
import { cn } from "cn";
import { formatPrice, gstNote } from "@/lib/money";
import { stockStatus, subsystemLabel, type ProductRow } from "@/lib/shop/catalogue";

const ICON: Record<string, typeof Box | undefined> = {
  POWERTRAIN: Cog,
  ELECTRICAL: Zap,
  SUSPENSION_STEERING: Gauge,
  BRAKES: Wrench,
  CHASSIS_BODY: Box,
  SAFETY_GEAR: HardHat,
  MERCHANDISE: Shirt,
};

export function ProductImage({ p, className }: { p: Pick<ProductRow, "images" | "name" | "subsystem">; className?: string }) {
  const img = (p.images as { src: string; alt: string }[])[0];
  const Icon = ICON[p.subsystem] ?? Box;
  return (
    <div className={cn("relative grid aspect-[4/3] place-items-center overflow-hidden bg-graphite/40", className)}>
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element -- processed by npm run photos
        <img src={img.src} alt={img.alt} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <>
          <Icon aria-hidden="true" className="size-10 text-steel" />
          <span className="sr-only">Photo coming soon</span>
        </>
      )}
    </div>
  );
}

export function StockBadge({ p }: { p: { stock: number; preorder: string; leadTimeDays: number | null } }) {
  const s = stockStatus(p);
  return (
    <span
      className={cn(
        "hud-label inline-flex items-center gap-1.5 text-[0.65rem]",
        s.kind === "in-stock" && "text-ok-green",
        s.kind === "low" && "text-helios-yellow",
        (s.kind === "preorder-now" || s.kind === "preorder-confirm") && "text-bone",
        s.kind === "out" && "text-steel",
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", s.kind === "in-stock" ? "bg-ok-green" : s.kind === "low" ? "bg-helios-yellow" : s.kind === "out" ? "bg-steel" : "bg-bone")} />
      {s.label}
    </span>
  );
}

export function ProductCard({ p, headingLevel = "h3" }: { p: ProductRow; headingLevel?: "h2" | "h3" }) {
  const H = headingLevel;
  return (
    <article className="group relative flex h-full flex-col border border-graphite bg-carbon transition-colors hover:border-helios-yellow/60">
      <ProductImage p={p} />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="hud-label text-[0.6rem] text-steel">{subsystemLabel(p.subsystem)}</p>
        <H className="font-sans text-base font-semibold normal-case not-italic leading-snug tracking-normal">
          <Link href={`/shop/${p.slug}`} className="after:absolute after:inset-0">
            {p.name}
          </Link>
        </H>
        <p className="font-hud text-xs text-steel">{p.partNumber}</p>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-2">
          <span className="font-display text-2xl font-extrabold italic">{formatPrice(p.pricePaise)}</span>
          {p.pricePaise !== null && gstNote(p.gstIncluded) && <span className="text-xs text-steel">{gstNote(p.gstIncluded)}</span>}
        </div>
        <StockBadge p={p} />
        {p.fits.length > 0 && <p className="text-xs text-steel">Fits {p.fits.map((f) => f.variant.name).join(", ")}</p>}
      </div>
    </article>
  );
}

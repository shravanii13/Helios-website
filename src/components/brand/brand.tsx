import type { ComponentProps, ReactNode } from "react";
import { cn } from "cn";
import { formatINR, formatLakh } from "@/lib/money";

/** Price in display type. null = to be confirmed. */
export function Price({
  paise,
  from = false,
  lakh = false,
  note,
  className,
  size = "md",
}: {
  paise: number | null;
  from?: boolean;
  /** Show as "₹7.2 L" (vehicle prices). */
  lakh?: boolean;
  /** e.g. "incl. GST"; leave empty when unknown. */
  note?: string | null;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const sizes = { sm: "text-xl", md: "text-3xl", lg: "text-5xl", xl: "text-6xl md:text-7xl" };
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2 gap-y-1", className)}>
      {from && paise !== null && <span className="hud-label text-steel">From</span>}
      <span className={cn("font-display-x leading-none tabular-nums", sizes[size])}>
        {paise === null ? "Price TBC" : (lakh ? formatLakh : formatINR)(paise)}
      </span>
      {note && paise !== null && <span className="text-sm text-steel">{note}</span>}
    </span>
  );
}

export function HudLabel({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("hud-label text-steel", className)} {...props} />;
}

/** Thin HUD corner brackets around any block. */
export function HudFrame({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("hud-frame p-5 md:p-6", className)} {...props} />;
}

/** Hazard-stripe divider. Decorative. */
export function Hazard({ thin = false, className }: { thin?: boolean; className?: string }) {
  return <div aria-hidden="true" className={cn(thin ? "hazard-thin" : "hazard", className)} />;
}

/** Eyebrow + display heading pair used at the top of sections. */
export function SectionHeading({
  eyebrow,
  title,
  as: Tag = "h2",
  className,
  children,
}: {
  eyebrow?: string;
  title: ReactNode;
  as?: "h1" | "h2" | "h3";
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("space-y-3", className)}>
      {eyebrow && <p className="hud-label text-helios-yellow">{eyebrow}</p>}
      <Tag className={cn(Tag === "h1" ? "text-5xl sm:text-6xl md:text-7xl" : "text-4xl md:text-5xl")}>{title}</Tag>
      {children && <div className="max-w-prose text-steel">{children}</div>}
    </div>
  );
}

/** Clean empty state for a catalogue the team hasn't published yet. */
export function ComingSoon({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div className={cn("hud-frame space-y-3 p-6 md:p-10", className)}>
      <p className="font-display text-3xl font-extrabold italic uppercase">Coming soon</p>
      {children && <div className="max-w-prose text-steel">{children}</div>}
    </div>
  );
}

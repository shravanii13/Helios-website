import { cn } from "cn";

/** The Helios range name in the display face. Set the size with a text-* class. */
export function HeliosWordmark({ className }: { className?: string }) {
  return <span className={cn("block font-display font-extrabold italic uppercase leading-[0.85] tracking-tight", className)}>Helios</span>;
}

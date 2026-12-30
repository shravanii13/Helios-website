"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "cn";
import { mainNav, isActive, type NavLink } from "@/lib/nav";

/**
 * Desktop navigation. Groups use the disclosure pattern (button + aria-expanded),
 * which WAI-ARIA recommends for site navigation, not role="menu".
 * Escape closes a group and returns focus to its button; so does clicking outside,
 * tabbing out or navigating.
 */
export function DesktopNav({ className }: { className?: string }) {
  return <DesktopNavInner pathname={usePathname()} className={className} />;
}

/** The nav itself. Rendered with pathname "" as the static Suspense fallback (no active state). */
export function DesktopNavInner({ pathname, className }: { pathname: string; className?: string }) {
  const [open, setOpen] = useState<string | null>(null);

  // Close any open group on navigation (adjusting state during render).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(null);
  }

  return (
    <nav aria-label="Main" className={className}>
      <ul className="flex items-center gap-1">
        {mainNav.map((item) =>
          "children" in item ? (
            <li key={item.label} className="relative">
              <NavGroup
                label={item.label}
                links={item.children}
                pathname={pathname}
                open={open === item.label}
                onOpenChange={(o) => setOpen(o ? item.label : null)}
              />
            </li>
          ) : (
            <li key={item.href}>
              <TopLink href={item.href} label={item.label} active={isActive(pathname, item.href)} />
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

const linkBase =
  "relative inline-flex min-h-11 items-center gap-1 px-3 font-display text-[0.95rem] font-semibold uppercase tracking-[0.08em] text-bone/85 transition-colors hover:text-bone";

function ActiveBar({ show }: { show: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute inset-x-3 bottom-1.5 h-[3px] -skew-x-12 bg-helios-yellow transition-opacity",
        show ? "opacity-100" : "opacity-0",
      )}
    />
  );
}

function TopLink({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cn(linkBase, active && "text-bone")}>
      {label}
      <ActiveBar show={active} />
    </Link>
  );
}

function NavGroup({
  label,
  links,
  pathname,
  open,
  onOpenChange,
}: {
  label: string;
  links: NavLink[];
  pathname: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const groupActive = links.some((l) => pathname === l.href);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onOpenChange(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div
      ref={wrap}
      onBlur={(e) => {
        if (open && !wrap.current?.contains(e.relatedTarget as Node | null)) onOpenChange(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => onOpenChange(!open)}
        className={cn(linkBase, (open || groupActive) && "text-bone")}
      >
        {label}
        <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", open && "rotate-180")} />
        <ActiveBar show={groupActive} />
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute left-0 top-full z-50 mt-1 w-72 border border-graphite bg-carbon p-2 shadow-2xl shadow-black/60"
      >
        <div aria-hidden="true" className="hazard-thin mb-2" />
        <ul>
          {links.map((l) => {
            const active = pathname === l.href;
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "block min-h-11 px-3 py-2 hover:bg-graphite focus-visible:bg-graphite",
                    active && "border-l-2 border-helios-yellow bg-graphite/60",
                  )}
                >
                  <span className="block font-display text-base font-semibold uppercase tracking-[0.06em]">{l.label}</span>
                  {l.description && <span className="block text-sm text-steel">{l.description}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu } from "lucide-react";
import { cn } from "cn";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { mainNav, isActive } from "@/lib/nav";

/**
 * Full-screen mobile menu. Radix Dialog underneath gives the focus trap, Escape
 * to close, focus return and aria-modal for free.
 */
export function MobileMenu({ className }: { className?: string }) {
  return <MobileMenuInner pathname={usePathname()} className={className} />;
}

/** The menu itself. Rendered with pathname "" as the static Suspense fallback. */
export function MobileMenuInner({ pathname, className }: { pathname: string; className?: string }) {
  const [open, setOpen] = useState(false);
  // Close on navigation (adjusting state during render, not in an effect).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className={className} aria-label="Open menu">
          <Menu className="size-6" aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full max-w-none overflow-y-auto border-l-0 bg-asphalt p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none"
      >
        <div aria-hidden="true" className="hazard" />
        <div className="px-6 pb-10 pt-6">
          <SheetTitle className="hud-label text-helios-yellow">Menu</SheetTitle>
          <SheetDescription className="sr-only">Site navigation</SheetDescription>
          <nav aria-label="Main" className="mt-6">
            <ul className="space-y-6">
              {mainNav.map((item) =>
                "children" in item ? (
                  <li key={item.label}>
                    <p className="hud-label mb-2 text-steel">{item.label}</p>
                    <ul className="border-l border-graphite">
                      {item.children.map((l) => (
                        <li key={l.href}>
                          <MenuLink href={l.href} label={l.label} active={pathname === l.href} small />
                        </li>
                      ))}
                    </ul>
                  </li>
                ) : (
                  <li key={item.href}>
                    <MenuLink href={item.href} label={item.label} active={isActive(pathname, item.href)} />
                  </li>
                ),
              )}
            </ul>
          </nav>
          <div className="mt-10 flex flex-col gap-4">
            <Button asChild size="lg">
              <Link href="/test-ride">Book a test ride</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/service">Book a service</Link>
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function MenuLink({ href, label, active, small }: { href: string; label: string; active: boolean; small?: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center font-display font-extrabold italic uppercase leading-none tracking-tight",
        small ? "pl-4 text-2xl" : "text-4xl",
        active ? "text-helios-yellow" : "text-bone hover:text-helios-yellow",
      )}
    >
      {label}
    </Link>
  );
}

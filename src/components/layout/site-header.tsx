import Link from "next/link";
import { ShoppingCart, UserRound } from "lucide-react";
import { Suspense } from "react";
import { DesktopNav, DesktopNavInner } from "./desktop-nav";
import { MobileMenu, MobileMenuInner } from "./mobile-menu";
import { cartCount } from "@/lib/shop/cart";


export function Logo() {
  return (
    <Link href="/" className="group flex min-h-11 shrink-0 items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized static asset */}
      <img src="/brand/thr-bull-96.webp" alt="" width={96} height={70} className="h-8 w-auto sm:h-9" />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[1.05rem] font-extrabold italic uppercase tracking-tight sm:text-lg">Team Helios Racing</span>{" "}
        <span className="hud-label text-[0.6rem] text-helios-yellow">Sales &amp; Service</span>
        <span className="sr-only"> home</span>
      </span>
    </Link>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-graphite bg-asphalt/95 backdrop-blur supports-[backdrop-filter]:bg-asphalt/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 md:px-6">
        <Logo />
        {/* The active-link state needs the URL; the static shell shows the nav without it. */}
        <Suspense fallback={<DesktopNavInner pathname="" className="ml-4 hidden xl:block" />}>
          <DesktopNav className="ml-4 hidden xl:block" />
        </Suspense>
        <div className="ml-auto flex items-center gap-1">
          {/* Live cart count (reads the cart cookie), streamed in after the static shell. */}
          <Suspense fallback={<CartLink count={0} />}>
            <CartCount />
          </Suspense>
          <IconLink href="/account" label="Your account">
            <UserRound className="size-5" aria-hidden="true" />
          </IconLink>
          <Suspense fallback={<MobileMenuInner pathname="" className="xl:hidden" />}>
            <MobileMenu className="xl:hidden" />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

async function CartCount() {
  return <CartLink count={await cartCount()} />;
}

function CartLink({ count }: { count: number }) {
  return (
    <Link
      href="/cart"
      aria-label={count ? `Cart, ${count} item${count === 1 ? "" : "s"}` : "Cart"}
      title="Cart"
      className="relative inline-flex size-11 items-center justify-center rounded-sm text-bone/85 hover:bg-graphite hover:text-bone"
    >
      <ShoppingCart className="size-5" aria-hidden="true" />
      {count > 0 && (
        <span aria-hidden="true" className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-helios-yellow px-1 font-hud text-[0.6rem] font-semibold leading-4 text-asphalt">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

function IconLink({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className="inline-flex size-11 items-center justify-center rounded-sm text-bone/85 hover:bg-graphite hover:text-bone"
    >
      {children}
    </Link>
  );
}

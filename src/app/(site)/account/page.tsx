import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { isStaffRole } from "@/lib/auth/roles";
import { manageUrl } from "@/lib/booking/service";
import { formatIST } from "@/lib/booking/time";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { orderPath } from "@/lib/shop/orders";
import { COMPONENT_LABEL } from "@/lib/warranty";
import { claimUrl } from "@/lib/warranty-claims";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false } };

const words = (s: string) => s.replace(/_/g, " ").toLowerCase();
const path = (url: string) => new URL(url).pathname;

function Section({ title, empty, children }: { title: string; empty: ReactNode; children: ReactNode[] }) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="font-display text-2xl font-semibold uppercase italic">{title}</h2>
      {children.length ? <ul className="divide-y divide-border border-y border-border">{children}</ul> : <p className="text-steel">{empty}</p>}
    </section>
  );
}

function Row({ title, detail, href }: { title: string; detail: string; href?: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-steel">{detail}</p>
      </div>
      {href && (
        <Link href={href} prefetch={false} className="inline-flex min-h-11 items-center underline decoration-helios-yellow decoration-2 underline-offset-4">
          View<span className="sr-only"> {title}</span>
        </Link>
      )}
    </li>
  );
}

async function Account() {
  const user = await requireUser("/account");
  // The sign-in link proved this address is theirs, so records made with it are theirs.
  const mine = { OR: [{ userId: user.id }, { email: { equals: user.email, mode: "insensitive" as const } }] };
  const [vehicles, bookings, orders, claims] = await Promise.all([
    db.ownedVehicle.findMany({ where: mine, include: { variant: { select: { name: true } } }, orderBy: { registeredAt: "desc" } }),
    db.booking.findMany({ where: mine, include: { location: { select: { name: true } } }, orderBy: { startsAt: "desc" }, take: 50 }),
    db.order.findMany({ where: mine, include: { items: { select: { name: true, qty: true } } }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.warrantyClaim.findMany({ where: { vehicle: mine }, include: { vehicle: { select: { vin: true } } }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-steel">
          Signed in as <strong className="text-bone">{user.email}</strong>
        </p>
        <div className="flex gap-3">
          {isStaffRole(user.role) && (
            <Button asChild variant="secondary">
              <Link href="/admin">Admin panel</Link>
            </Button>
          )}
          <form action={signOut}>
            <Button type="submit" variant="secondary">
              Sign out
            </Button>
          </form>
        </div>
      </div>
      <Section title="Vehicles" empty={<>No vehicles registered with this email. <Link href="/warranty/register" className="underline">Register one</Link>.</>}>
        {vehicles.map((v) => (
          <Row key={v.id} title={v.variant.name} detail={`VIN ${v.vin} · bought ${formatIST(v.purchaseDate, "d MMM yyyy")}`} />
        ))}
      </Section>
      <Section title="Bookings" empty="No bookings yet.">
        {bookings.map((b) => (
          <Row key={b.id} title={`${b.ref} · ${words(b.kind)}`} detail={`${formatIST(b.startsAt, "EEE d MMM yyyy, h:mm a")} IST · ${b.location.name} · ${words(b.status)}`} href={path(manageUrl(b))} />
        ))}
      </Section>
      <Section title="Orders" empty="No orders yet.">
        {orders.map((o) => (
          <Row key={o.id} title={o.number} detail={`${o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")} · ${formatINR(o.totalPaise)} · ${words(o.status)}`} href={orderPath(o)} />
        ))}
      </Section>
      <Section title="Warranty claims" empty="No claims.">
        {claims.map((c) => (
          <Row key={c.id} title={`${c.ref} · ${COMPONENT_LABEL[c.component] ?? c.component}`} detail={`VIN ${c.vehicle.vin} · ${words(c.status)}`} href={path(claimUrl(c))} />
        ))}
      </Section>
    </div>
  );
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-14">
      <h1 className="mb-8 font-display text-4xl font-bold uppercase italic">Your account</h1>
      <Suspense fallback={<p className="text-steel">Loading your records…</p>}>
        <Account />
      </Suspense>
    </div>
  );
}

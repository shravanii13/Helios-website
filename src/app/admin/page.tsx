import type { Metadata } from "next";
import { A, PageTitle, Panel, Table, words } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { addDaysISO, formatIST, istDateKey, istInstant } from "@/lib/booking/time";
import { db } from "@/lib/db";

export const instant = false;
export const metadata: Metadata = { title: "Dashboard" };

export default async function Page() {
  await requireStaff();
  const today = istDateKey(new Date());
  const range = { gte: istInstant(today, "00:00"), lt: istInstant(addDaysISO(today, 1), "00:00") };
  const [bookings, openOrders, claims, leads, handoffs, quotes, unanswered] = await Promise.all([
    db.booking.findMany({ where: { startsAt: range, status: { not: "CANCELLED" } }, include: { location: { select: { name: true } } }, orderBy: { startsAt: "asc" } }),
    db.order.count({ where: { status: { in: ["PLACED", "CONFIRMED", "PROCURING", "IN_PRODUCTION", "SHIPPED", "READY_FOR_PICKUP"] } } }),
    db.warrantyClaim.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
    db.lead.count({ where: { status: "NEW" } }),
    db.handoffTicket.count({ where: { status: "OPEN" } }),
    db.quoteRequest.count({ where: { status: "REQUESTED" } }),
    db.unansweredQuestion.count({ where: { resolved: false } }),
  ]);
  const tiles = [
    { label: "Open orders", n: openOrders, href: "/admin/orders" },
    { label: "Pending warranty claims", n: claims, href: "/admin/claims" },
    { label: "New leads", n: leads, href: "/admin/leads" },
    { label: "Open chat handoffs", n: handoffs, href: "/admin/chat" },
    { label: "Quotes to price", n: quotes, href: "/admin/quotes" },
    { label: "Unanswered questions", n: unanswered, href: "/admin/chat" },
  ];
  const table = (list: typeof bookings, caption: string) => (
    <Table
      caption={caption}
      head={["Time", "Booking", "Customer", "Where", "Status"]}
      empty="None today."
      rows={list.map((b) => ({ key: b.id, cells: [formatIST(b.startsAt, "h:mm a"), <A key="r" href={`/admin/jobs/${b.id}`}>{b.ref}</A>, b.name, b.location.name, words(b.status)] }))}
    />
  );
  return (
    <>
      <PageTitle>Dashboard</PageTitle>
      <ul className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map((t) => (
          <li key={t.label} className="border border-border bg-carbon p-4">
            <p className="font-display text-4xl font-bold">{t.n}</p>
            <A href={t.href}>{t.label}</A>
          </li>
        ))}
      </ul>
      <Panel title="Today's test rides">{table(bookings.filter((b) => b.kind === "TEST_RIDE"), "Today's test rides")}</Panel>
      <Panel title="Today's service jobs">{table(bookings.filter((b) => b.kind !== "TEST_RIDE"), "Today's service jobs")}</Panel>
    </>
  );
}

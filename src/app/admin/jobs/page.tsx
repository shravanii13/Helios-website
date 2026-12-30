import type { Metadata } from "next";
import { A, Flash, PageTitle, Table, when, words, type SearchParams, one } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const instant = false;
export const metadata: Metadata = { title: "Jobs" };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const done = one((await searchParams).show) === "done";
  const list = await db.booking.findMany({
    where: { status: done ? { in: ["COMPLETED", "CANCELLED", "NO_SHOW"] } : { in: ["BOOKED", "CHECKED_IN", "IN_SERVICE", "READY"] } },
    include: { location: { select: { name: true } } },
    orderBy: { startsAt: done ? "desc" : "asc" },
    take: 200,
  });
  return (
    <>
      <PageTitle action={<A href={done ? "/admin/jobs" : "/admin/jobs?show=done"}>{done ? "Show open jobs" : "Show finished jobs"}</A>}>Jobs and rides</PageTitle>
      <Flash searchParams={searchParams} />
      <Table
        caption="Bookings"
        head={["Booking", "Type", "When (IST)", "Where", "Customer", "Status"]}
        rows={list.map((b) => ({ key: b.id, cells: [<A key="r" href={`/admin/jobs/${b.id}`}>{b.ref}</A>, words(b.kind), when(b.startsAt), b.location.name, b.name, words(b.status)] }))}
      />
    </>
  );
}

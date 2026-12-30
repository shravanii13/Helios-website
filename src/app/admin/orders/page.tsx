import type { Metadata } from "next";
import { A, Flash, PageTitle, Table, when, words, type SearchParams } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";

export const instant = false;
export const metadata: Metadata = { title: "Orders" };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const list = await db.order.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <>
      <PageTitle>Orders</PageTitle>
      <Flash searchParams={searchParams} />
      <Table
        caption="Orders"
        head={["Order", "Placed (IST)", "Customer", "Total", "Paid", "Status"]}
        rows={list.map((o) => ({ key: o.id, cells: [<A key="r" href={`/admin/orders/${o.id}`}>{o.number}</A>, when(o.createdAt), o.name, formatINR(o.totalPaise), o.paidAt ? "Yes" : "No", words(o.status)] }))}
      />
    </>
  );
}

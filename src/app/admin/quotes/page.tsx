import type { Metadata } from "next";
import { A, Flash, PageTitle, Table, when, words, type SearchParams } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const instant = false;
export const metadata: Metadata = { title: "Quotes" };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const list = await db.quoteRequest.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <>
      <PageTitle>Quote requests</PageTitle>
      <Flash searchParams={searchParams} />
      <Table
        caption="Quote requests"
        head={["Request", "Received (IST)", "From", "Status"]}
        rows={list.map((q) => ({ key: q.id, cells: [<A key="r" href={`/admin/quotes/${q.id}`}>{q.ref}</A>, when(q.createdAt), q.organisation ? `${q.name}, ${q.organisation}` : q.name, words(q.status)] }))}
      />
    </>
  );
}

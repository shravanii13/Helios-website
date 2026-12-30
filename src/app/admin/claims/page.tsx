import type { Metadata } from "next";
import { A, Flash, PageTitle, Table, when, words, type SearchParams } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { COMPONENT_LABEL } from "@/lib/warranty";

export const instant = false;
export const metadata: Metadata = { title: "Warranty claims" };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const list = await db.warrantyClaim.findMany({ include: { vehicle: true }, orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <>
      <PageTitle>Warranty claims</PageTitle>
      <Flash searchParams={searchParams} />
      <Table
        caption="Warranty claims"
        head={["Claim", "Raised (IST)", "Component", "VIN", "Owner", "Status"]}
        rows={list.map((c) => ({ key: c.id, cells: [<A key="r" href={`/admin/claims/${c.id}`}>{c.ref}</A>, when(c.createdAt), COMPONENT_LABEL[c.component] ?? c.component, c.vehicle.vin, c.vehicle.ownerName, words(c.status)] }))}
      />
    </>
  );
}

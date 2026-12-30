import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { A, ActionForm, Flash, PageTitle, Table, type SearchParams } from "@/components/admin/ui";
import { catalogueResource } from "@/lib/admin/catalogue";
import { requireStaff } from "@/lib/auth/session";
import { setEntryActive } from "../actions";

export const instant = false;
export const metadata: Metadata = { title: "Catalogue" };

export default async function Page({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: SearchParams }) {
  await requireStaff();
  const { resource: key } = await params;
  const r = catalogueResource(key);
  if (!r) notFound();
  const rows = await r.list();
  const back = `/admin/catalogue/${key}`;
  return (
    <>
      <PageTitle action={r.canCreate ? <A href={`${back}/new`}>Add new</A> : undefined}>{r.title}</PageTitle>
      <Flash searchParams={searchParams} />
      <Table
        caption={r.title}
        head={["Name", "Details", "On site"]}
        rows={rows.map((row) => ({
          key: row.id,
          cells: [
            <A key="n" href={`${back}/${row.id}`}>{row.label}</A>,
            row.detail,
            row.active === null ? (
              "—"
            ) : (
              <ActionForm key="a" action={setEntryActive} back={back} hidden={{ resource: key, id: row.id, active: String(!row.active) }} submit={row.active ? "Hide" : "Show"} variant="secondary" label={`${row.active ? "Hide" : "Show"} ${row.label}`} />
            ),
          ],
        }))}
      />
    </>
  );
}

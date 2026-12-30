import type { Metadata } from "next";
import { PageTitle, Table, when } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const instant = false;
export const metadata: Metadata = { title: "Audit log" };

export default async function Page() {
  await requireStaff();
  const list = await db.auditLog.findMany({ include: { actor: { select: { email: true } } }, orderBy: { createdAt: "desc" }, take: 300 });
  return (
    <>
      <PageTitle>Audit log</PageTitle>
      <Table
        caption="Audit log"
        head={["When (IST)", "Who", "Action", "Record", "Details"]}
        rows={list.map((a) => ({
          key: a.id,
          cells: [when(a.createdAt), a.actor.email, a.action, `${a.entity}${a.entityId ? ` ${a.entityId}` : ""}`, a.diff ? <code key="d" className="block max-w-xs break-words text-xs">{JSON.stringify(a.diff).slice(0, 400)}</code> : "—"],
        }))}
      />
    </>
  );
}

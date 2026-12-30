import type { Metadata } from "next";
import { A, PageTitle, Table, when, words } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const instant = false;
export const metadata: Metadata = { title: "Outbox" };

export default async function Page() {
  await requireStaff();
  const list = await db.emailLog.findMany({ orderBy: { createdAt: "desc" }, take: 200, select: { id: true, createdAt: true, subject: true, originalTo: true, to: true, status: true } });
  return (
    <>
      <PageTitle>Outbox</PageTitle>
      <p className="mb-4 text-steel">The last 200 emails the site wrote. In demo mode they go to a test inbox, not to the person shown.</p>
      <Table
        caption="Emails"
        head={["When (IST)", "Subject", "For", "Delivered to", "Status"]}
        rows={list.map((e) => ({ key: e.id, cells: [when(e.createdAt), <A key="s" href={`/admin/outbox/${e.id}`}>{e.subject}</A>, e.originalTo, e.to, words(e.status)] }))}
      />
    </>
  );
}

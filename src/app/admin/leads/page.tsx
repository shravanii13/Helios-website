import type { Metadata } from "next";
import { ActionForm, Flash, PageTitle, Table, when, words, type SearchParams } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { setLeadStatus } from "./actions";

export const instant = false;
export const metadata: Metadata = { title: "Leads" };

const NEXT: Record<string, string[]> = { NEW: ["CONTACTED", "CLOSED"], CONTACTED: ["CLOSED"], CLOSED: ["NEW"] };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const list = await db.lead.findMany({ include: { financeOption: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <>
      <PageTitle
        action={
          // A plain link: a download must never be prefetched.
          <a href="/admin/leads/export" className="underline decoration-helios-yellow decoration-2 underline-offset-4">
            Download CSV
          </a>
        }
      >
        Leads
      </PageTitle>
      <Flash searchParams={searchParams} />
      <Table
        caption="Leads"
        head={["Received (IST)", "Type", "Name", "Contact", "About", "Status"]}
        rows={list.map((l) => ({
          key: l.id,
          cells: [
            when(l.createdAt),
            words(l.type),
            l.name,
            <span key="c">
              {l.phone}
              <br />
              {l.email}
            </span>,
            [l.financeOption?.name, (l.config as { variant?: { name?: string } } | null)?.variant?.name, l.message].filter(Boolean).join(" · ") || "—",
            <div key="s" className="space-y-1">
              <p>{words(l.status)}</p>
              {NEXT[l.status].map((s) => (
                <ActionForm key={s} action={setLeadStatus} back="/admin/leads" hidden={{ id: l.id, status: s }} submit={`Mark ${s.toLowerCase()}`} variant="secondary" label={`Mark ${l.name} ${s.toLowerCase()}`} />
              ))}
            </div>,
          ],
        }))}
      />
    </>
  );
}

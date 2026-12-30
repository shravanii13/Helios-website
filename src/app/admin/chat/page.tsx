import type { Metadata } from "next";
import { A, ActionForm, Flash, PageTitle, Panel, Table, when, type SearchParams } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { closeHandoff, resolveQuestion } from "./actions";

export const instant = false;
export const metadata: Metadata = { title: "Chat" };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const [handoffs, questions, sessions] = await Promise.all([
    db.handoffTicket.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" } }),
    db.unansweredQuestion.findMany({ where: { resolved: false }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.chatSession.findMany({ where: { messages: { some: {} } }, include: { _count: { select: { messages: true } } }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  return (
    <>
      <PageTitle>Chat</PageTitle>
      <Flash searchParams={searchParams} />
      <Panel title="Open handoffs">
        <Table
          caption="Open handoffs"
          head={["Raised (IST)", "Who", "Summary", ""]}
          empty="No open handoffs."
          rows={handoffs.map((h) => ({
            key: h.id,
            cells: [
              when(h.createdAt),
              [h.name, h.email, h.phone].filter(Boolean).join(" · "),
              <span key="s">
                {h.summary} {h.sessionId && <A href={`/admin/chat/${h.sessionId}`}>Transcript</A>}
              </span>,
              <ActionForm key="x" action={closeHandoff} back="/admin/chat" hidden={{ id: h.id }} submit="Close" variant="secondary" label={`Close handoff from ${h.name ?? "visitor"}`} />,
            ],
          }))}
        />
      </Panel>
      <Panel title="Couldn't answer">
        <Table
          caption="Unanswered questions"
          head={["Asked (IST)", "Question", ""]}
          empty="Nothing outstanding."
          rows={questions.map((q) => ({
            key: q.id,
            cells: [
              when(q.createdAt),
              <span key="q">
                {q.question} {q.sessionId && <A href={`/admin/chat/${q.sessionId}`}>Transcript</A>}
              </span>,
              <ActionForm key="x" action={resolveQuestion} back="/admin/chat" hidden={{ id: q.id }} submit="Dealt with" variant="secondary" label={`Dealt with: ${q.question}`} />,
            ],
          }))}
        />
      </Panel>
      <Panel title="Recent conversations">
        <p className="text-sm text-steel">Kept for 30 days, with sensitive numbers removed.</p>
        <Table caption="Recent conversations" head={["Started (IST)", "Messages"]} rows={sessions.map((s) => ({ key: s.id, cells: [<A key="r" href={`/admin/chat/${s.id}`}>{when(s.createdAt)}</A>, s._count.messages] }))} />
      </Panel>
    </>
  );
}

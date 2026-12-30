import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { A, PageTitle, when } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const instant = false;
export const metadata: Metadata = { title: "Transcript" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const s = await db.chatSession.findUnique({ where: { id }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  if (!s) notFound();
  return (
    <>
      <PageTitle action={<A href="/admin/chat">Back to chat</A>}>Transcript</PageTitle>
      <ol className="space-y-3">
        {s.messages.map((m) => {
          const c = m.content as { text?: string; tools?: string[] };
          return (
            <li key={m.id} className="border border-border p-3">
              <p className="text-sm text-steel">
                {m.role === "user" ? "Visitor" : "Assistant"} · {when(m.createdAt)}
                {c.tools?.length ? ` · used ${c.tools.join(", ")}` : ""}
              </p>
              <p className="whitespace-pre-wrap">{c.text || "(no text)"}</p>
            </li>
          );
        })}
      </ol>
    </>
  );
}

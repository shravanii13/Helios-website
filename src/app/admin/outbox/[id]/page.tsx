import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { A, PageTitle, when } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const instant = false;
export const metadata: Metadata = { title: "Email" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const e = await db.emailLog.findUnique({ where: { id } });
  if (!e) notFound();
  // A sign-in link is a key to someone's account. Staff must not be able to use another person's.
  const hidden = e.template.startsWith("auth.");
  return (
    <>
      <PageTitle action={<A href="/admin/outbox">Back to outbox</A>}>Email</PageTitle>
      <p>
        <strong>{e.subject}</strong>
      </p>
      <p className="mb-4 text-steel">
        For {e.originalTo}, delivered to {e.to} · {when(e.createdAt)} {e.error && `· ${e.error}`}
      </p>
      {hidden ? <p>Sign-in emails aren&apos;t shown, because the link in them signs in as that person.</p> : <iframe title={`Email: ${e.subject}`} sandbox="" srcDoc={e.html} className="h-[70vh] w-full border border-border bg-white" />}
    </>
  );
}

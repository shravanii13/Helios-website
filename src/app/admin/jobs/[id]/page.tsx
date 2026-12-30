import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm, Check, Flash, PageTitle, Panel, Table, Text, when, words, type SearchParams } from "@/components/admin/ui";
import { nextJobStep } from "@/lib/admin/flows";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { downloadUrl } from "@/lib/storage/uploads";
import { advanceJob, cancelJob, markNoShow } from "../actions";

export const instant = false;
export const metadata: Metadata = { title: "Booking" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  await requireStaff();
  const { id } = await params;
  const b = await db.booking.findUnique({
    where: { id },
    include: { location: true, variant: { select: { name: true } }, serviceTypes: { include: { serviceType: true } }, events: { orderBy: { createdAt: "asc" } }, uploads: true },
  });
  if (!b) notFound();
  const next = nextJobStep(b.kind, b.status);
  const back = `/admin/jobs/${b.id}`;
  const files = await Promise.all(b.uploads.map(async (u) => ({ id: u.id, name: u.originalName, url: await downloadUrl(u.id) })));
  const details = Object.entries((b.details ?? {}) as Record<string, unknown>).filter(([, v]) => v !== null && v !== "");
  const rows: [string, string][] = [
    ["Type", words(b.kind)],
    ["Status", words(b.status)],
    ["When", `${when(b.startsAt)} IST`],
    ["Where", b.location.name],
    ["Customer", b.name],
    ["Phone", b.phone],
    ["Email", b.email],
    ...(b.variant ? ([["Variant", b.variant.name]] as [string, string][]) : []),
    ...(b.vin ? ([["VIN", b.vin]] as [string, string][]) : []),
    ...(b.serviceTypes.length ? ([["Services", b.serviceTypes.map((s) => s.serviceType.name).join(", ")]] as [string, string][]) : []),
    ...details.map(([k, v]) => [words(k), String(v)] as [string, string]),
  ];
  return (
    <>
      <PageTitle>{b.ref}</PageTitle>
      <Flash searchParams={searchParams} />
      <dl className="mb-8 grid gap-x-6 gap-y-2 sm:grid-cols-[10rem_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-steel">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {files.length > 0 && (
        <Panel title="Photos">
          <ul>
            {files.map((f) => (
              <li key={f.id}>{f.url ? <a className="underline" href={f.url}>{f.name}</a> : f.name}</li>
            ))}
          </ul>
        </Panel>
      )}
      {next && (
        <Panel title="Next step">
          <ActionForm action={advanceJob} back={back} hidden={{ id: b.id, to: next }} submit={`Mark ${words(next).toLowerCase()}`} label="Next step">
            <Text label="Note (optional, staff only)" name="note" maxLength={500} />
          </ActionForm>
        </Panel>
      )}
      {b.status === "BOOKED" && (
        <Panel title="Cancel or missed">
          <ActionForm action={cancelJob} back={back} hidden={{ id: b.id }} submit="Cancel booking" variant="destructive" label="Cancel booking">
            <Text label="Reason" name="reason" required minLength={3} maxLength={300} />
            <Check label="Yes, cancel this booking and email the customer" required />
          </ActionForm>
          <ActionForm action={markNoShow} back={back} hidden={{ id: b.id }} submit="Mark as missed" variant="secondary" label="Mark as missed" />
        </Panel>
      )}
      <Panel title="History">
        <Table caption="History" head={["When", "Status", "Note"]} rows={b.events.map((e) => ({ key: e.id, cells: [when(e.createdAt), words(e.status), e.note ?? "—"] }))} />
      </Panel>
    </>
  );
}

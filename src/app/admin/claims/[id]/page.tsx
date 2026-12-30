import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { A, ActionForm, Area, Flash, PageTitle, Panel, Table, when, words, type SearchParams } from "@/components/admin/ui";
import { nextClaimSteps } from "@/lib/admin/flows";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { downloadUrl } from "@/lib/storage/uploads";
import { COMPONENT_LABEL } from "@/lib/warranty";
import { decideClaim } from "../actions";

export const instant = false;
export const metadata: Metadata = { title: "Warranty claim" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  await requireStaff();
  const { id } = await params;
  const c = await db.warrantyClaim.findUnique({
    where: { id },
    include: { vehicle: { include: { variant: { select: { name: true } } } }, events: { orderBy: { createdAt: "asc" } }, uploads: true, booking: true },
  });
  if (!c) notFound();
  const back = `/admin/claims/${c.id}`;
  const steps = nextClaimSteps(c.status);
  const files = await Promise.all(c.uploads.map(async (u) => ({ id: u.id, name: u.originalName, url: await downloadUrl(u.id) })));
  return (
    <>
      <PageTitle>{c.ref}</PageTitle>
      <Flash searchParams={searchParams} />
      <p className="mb-2">
        <strong>{words(c.status)}</strong> · {COMPONENT_LABEL[c.component] ?? c.component} · {c.vehicle.variant.name}
      </p>
      <p className="mb-4 text-steel">
        VIN {c.vehicle.vin} · {c.vehicle.ownerName} · {c.vehicle.email} · {c.vehicle.phone}
        {c.odometerKm !== null && ` · ${c.odometerKm} km`}
        {c.hours !== null && ` · ${c.hours} h`}
      </p>
      <p className="mb-6 whitespace-pre-wrap">{c.description}</p>
      {c.booking && (
        <p className="mb-6">
          Service slot: <A href={`/admin/jobs/${c.booking.id}`}>{c.booking.ref}</A> ({when(c.booking.startsAt)} IST)
        </p>
      )}
      {files.length > 0 && (
        <Panel title="Photos">
          <ul>
            {files.map((f) => (
              <li key={f.id}>{f.url ? <a className="underline" href={f.url}>{f.name}</a> : f.name}</li>
            ))}
          </ul>
        </Panel>
      )}
      {steps.length > 0 && (
        <Panel title="Decision">
          {steps.includes("UNDER_REVIEW") && <ActionForm action={decideClaim} back={back} hidden={{ id: c.id, to: "UNDER_REVIEW" }} submit="Start review" variant="secondary" label="Start review" />}
          {steps.includes("APPROVED") && (
            <ActionForm action={decideClaim} back={back} hidden={{ id: c.id, to: "APPROVED" }} submit="Approve claim" label="Approve claim">
              <p className="text-sm text-steel">The customer is emailed a link to choose a warranty service slot.</p>
            </ActionForm>
          )}
          {steps.includes("REJECTED") && (
            <ActionForm action={decideClaim} back={back} hidden={{ id: c.id, to: "REJECTED" }} submit="Reject claim" variant="destructive" label="Reject claim">
              <Area label="Reason (the customer sees this)" name="reason" required minLength={5} maxLength={1000} rows={3} />
            </ActionForm>
          )}
          {steps.includes("RESOLVED") && <ActionForm action={decideClaim} back={back} hidden={{ id: c.id, to: "RESOLVED" }} submit="Mark resolved" label="Mark resolved" />}
        </Panel>
      )}
      <Panel title="History">
        <Table caption="History" head={["When", "Status", "Note"]} rows={c.events.map((e) => ({ key: e.id, cells: [when(e.createdAt), words(e.status), e.note ?? "—"] }))} />
      </Panel>
    </>
  );
}

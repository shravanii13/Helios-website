import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm, Area, Flash, PageTitle, Panel, Text, words, type SearchParams } from "@/components/admin/ui";
import { requireStaff } from "@/lib/auth/session";
import { istDateKey } from "@/lib/booking/time";
import { db } from "@/lib/db";
import { quotedItem, requestedItem } from "@/lib/shop/quotes";
import { downloadUrl } from "@/lib/storage/uploads";
import { replyToQuote } from "../actions";

export const instant = false;
export const metadata: Metadata = { title: "Quote request" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  await requireStaff();
  const { id } = await params;
  const q = await db.quoteRequest.findUnique({ where: { id }, include: { uploads: true } });
  if (!q) notFound();
  const items = z.array(requestedItem).parse(q.items);
  const quoted = q.quotedItems ? z.array(quotedItem).parse(q.quotedItems) : [];
  const files = await Promise.all(q.uploads.map(async (u) => ({ id: u.id, name: u.originalName, url: await downloadUrl(u.id) })));
  const open = q.status === "REQUESTED" || q.status === "QUOTED";
  return (
    <>
      <PageTitle>{q.ref}</PageTitle>
      <Flash searchParams={searchParams} />
      <p>
        <strong>{words(q.status)}</strong> · {q.name}
        {q.organisation && `, ${q.organisation}`} · {q.email} · {q.phone}
      </p>
      {q.notes && <p className="mt-3 whitespace-pre-wrap">{q.notes}</p>}
      {files.length > 0 && (
        <Panel title="Drawings">
          <ul>
            {files.map((f) => (
              <li key={f.id}>{f.url ? <a className="underline" href={f.url}>{f.name}</a> : f.name}</li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title={open ? "Price and reply" : "Items"}>
        {open ? (
          <ActionForm action={replyToQuote} back={`/admin/quotes/${q.id}`} hidden={{ id: q.id }} submit={q.status === "QUOTED" ? "Send revised quote" : "Send quote"} label="Price and reply">
            {items.map((it, i) => (
              <fieldset key={i} className="grid gap-3 border border-border p-3 sm:grid-cols-2">
                <legend className="px-1 font-semibold">
                  {it.qty} × {it.description} {it.partNumber && `(${it.partNumber})`}
                </legend>
                <Text label="Unit price (₹)" name={`price_${i}`} inputMode="decimal" required defaultValue={quoted[i] ? quoted[i].unitPricePaise / 100 : ""} />
                <Text label="Lead time (days, optional)" name={`lead_${i}`} type="number" min={0} max={365} defaultValue={quoted[i]?.leadTimeDays ?? ""} />
              </fieldset>
            ))}
            <Text label="Valid until (optional)" type="date" name="validUntil" defaultValue={q.validUntil ? istDateKey(q.validUntil) : ""} />
            <Area label="Staff note (not shown to the customer)" name="note" defaultValue={q.staffNote ?? ""} maxLength={1000} rows={2} />
          </ActionForm>
        ) : (
          <ul className="list-disc pl-5">
            {items.map((it, i) => (
              <li key={i}>
                {it.qty} × {it.description}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

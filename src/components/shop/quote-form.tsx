"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { FileUploader } from "@/components/forms/file-uploader";
import { submitQuote, type QuoteFormState } from "@/app/(site)/parts/quote/actions";

type Row = { key: number; description: string; partNumber: string; qty: string };

/** Request for quote: list items and quantities, add notes and drawings. */
export function QuoteForm({ accept, uploadHint, initialPart }: { accept: string; uploadHint: string; initialPart?: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<QuoteFormState, FormData>(submitQuote, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [rows, setRows] = useState<Row[]>([{ key: 1, description: "", partNumber: initialPart ?? "", qty: "1" }]);
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const err = state.status === "error" ? state.errors ?? {} : {};

  useEffect(() => {
    if (state.status === "ok") router.push(state.path);
  }, [state, router]);

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const items = rows.map(({ description, partNumber, qty }) => ({ description, partNumber, qty }));

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">What do you need?</legend>
        {rows.map((r, n) => (
          <div key={r.key} className="grid gap-3 border border-graphite bg-carbon p-3 sm:grid-cols-[2fr_1fr_6rem_auto] sm:items-end">
            <Field label={`Item ${n + 1}: description`} required>
              {(p) => <Input {...p} value={r.description} onChange={(e) => update(r.key, { description: e.target.value })} placeholder="e.g. Front A-arm, powder-coated" />}
            </Field>
            <Field label="Part number">
              {(p) => <Input {...p} value={r.partNumber} onChange={(e) => update(r.key, { partNumber: e.target.value })} spellCheck={false} />}
            </Field>
            <Field label="Qty" required>
              {(p) => <Input {...p} type="number" inputMode="numeric" min={1} max={1000} value={r.qty} onChange={(e) => update(r.key, { qty: e.target.value })} />}
            </Field>
            <button
              type="button"
              disabled={rows.length === 1}
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              className="grid size-11 place-items-center text-steel hover:text-bone disabled:opacity-30"
              aria-label={`Remove item ${n + 1}`}
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </button>
          </div>
        ))}
        {err.items && <p className="text-sm text-destructive">{err.items}</p>}
        <Button type="button" variant="secondary" size="sm" disabled={rows.length >= 20} onClick={() => setRows((rs) => [...rs, { key: Math.max(...rs.map((x) => x.key)) + 1, description: "", partNumber: "", qty: "1" }])}>
          <Plus aria-hidden="true" /> Add another item
        </Button>
      </fieldset>

      <Field label="Notes" hint="Material, finish, deadlines, anything that affects the price." error={err.notes}>
        {(p) => <Textarea {...p} name="notes" maxLength={2000} />}
      </Field>
      <FileUploader purpose="RFQ_DRAWING" name="drawings" label="Add drawings" hint={uploadHint} accept={accept} maxFiles={5} onBusyChange={setUploading} />

      <fieldset className="space-y-5">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">Your details</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name" required error={err.name}>
            {(p) => <Input {...p} name="name" autoComplete="name" />}
          </Field>
          <Field label="Team or organisation" error={err.organisation}>
            {(p) => <Input {...p} name="organisation" autoComplete="organization" />}
          </Field>
          <Field label="Mobile number" required error={err.phone}>
            {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" />}
          </Field>
          <Field label="Email" required error={err.email}>
            {(p) => <Input {...p} name="email" type="email" autoComplete="email" />}
          </Field>
        </div>
      </fieldset>

      <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="prepare this quote and contact you about it" error={err.consent} />
      {state.status === "error" && <FormAlert kind="error" title="We couldn't send the request">{state.message}</FormAlert>}
      <Button type="submit" size="lg" disabled={pending || uploading}>
        {pending ? "Sending…" : uploading ? "Waiting for uploads…" : "Request a quote"}
      </Button>
    </form>
  );
}

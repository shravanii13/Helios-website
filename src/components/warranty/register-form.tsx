"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { FileUploader } from "@/components/forms/file-uploader";
import { registerWarranty, type WarrantyFormState } from "@/app/(site)/warranty/actions";
import { useToday } from "@/components/forms/use-today";

const selectCls = "h-11 w-full rounded-sm border border-input bg-black/25 px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";

export function RegisterForm({ variants, accept, uploadHint }: { variants: { slug: string; name: string }[]; accept: string; uploadHint: string }) {
  const [state, action, pending] = useActionState<WarrantyFormState, FormData>(registerWarranty, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { today } = useToday();
  const err = state.status === "error" ? state.errors ?? {} : {};

  if (state.status === "ok") {
    return (
      <div className="space-y-6">
        <FormAlert kind="success" title="Your Helios is registered">
          {state.message}
        </FormAlert>
        <div className="flex flex-wrap gap-4">
          <Button asChild>
            <Link href="/warranty/status">Check your cover</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/warranty">Back to warranty</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <fieldset className="space-y-5">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">Vehicle</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Chassis / VIN number" required error={err.vin} hint="On the frame plate and on your invoice.">
            {(p) => <Input {...p} name="vin" autoCapitalize="characters" spellCheck={false} />}
          </Field>
          <Field label="Variant" required error={err.variant}>
            {(p) => (
              <select {...p} name="variant" defaultValue="" className={selectCls}>
                <option value="">Choose…</option>
                {variants.map((v) => (
                  <option key={v.slug} value={v.slug}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Purchase date" required error={err.purchaseDate}>
            {(p) => <Input {...p} name="purchaseDate" type="date" max={today || undefined} />}
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Invoice <span className="text-helios-yellow" aria-hidden="true">*</span>
          </p>
          <FileUploader purpose="INVOICE" name="invoice" label="Upload invoice" hint={uploadHint} accept={accept} maxFiles={1} onBusyChange={setUploading} />
          {err.invoice && <p className="text-sm text-destructive">{err.invoice}</p>}
        </div>
      </fieldset>

      <fieldset className="space-y-5">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">Owner</legend>
        <Field label="Full name" required error={err.name}>
          {(p) => <Input {...p} name="name" autoComplete="name" />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Mobile number" required error={err.phone} hint="You'll use this with the VIN to check cover and raise claims.">
            {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" />}
          </Field>
          <Field label="Email" required error={err.email}>
            {(p) => <Input {...p} name="email" type="email" autoComplete="email" />}
          </Field>
        </div>
      </fieldset>

      <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="register this vehicle for warranty and handle any claims" error={err.consent} />
      {state.status === "error" && <FormAlert kind="error" title="We couldn't register that">{state.message}</FormAlert>}
      <Button type="submit" size="lg" disabled={pending || uploading}>
        {pending ? "Registering…" : uploading ? "Waiting for upload…" : "Register for warranty"}
      </Button>
    </form>
  );
}

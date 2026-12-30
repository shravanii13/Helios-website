"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { FileUploader } from "@/components/forms/file-uploader";
import { raiseClaim, type WarrantyFormState } from "@/app/(site)/warranty/actions";
import { COMPONENT_LABEL } from "@/lib/warranty";
import { useToday } from "@/components/forms/use-today";

const selectCls = "h-11 w-full rounded-sm border border-input bg-black/25 px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";

/** Raise a warranty claim (PROMPT.md §4.6). */
export function ClaimForm({ accept, uploadHint }: { accept: string; uploadHint: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [state, action, pending] = useActionState<WarrantyFormState, FormData>(raiseClaim, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const err = state.status === "error" ? state.errors ?? {} : {};
  const { today, later: in60 } = useToday(60);

  useEffect(() => {
    if (state.status === "ok" && state.url) router.push(state.url);
  }, [state, router]);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <fieldset className="space-y-5">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">Your vehicle</legend>
        <p className="text-sm text-steel">Use the VIN and mobile number you registered for warranty.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Chassis / VIN number" required error={err.vin}>
            {(p) => <Input {...p} name="vin" defaultValue={params.get("vin") ?? ""} autoCapitalize="characters" spellCheck={false} />}
          </Field>
          <Field label="Registered mobile number" required error={err.phone}>
            {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" />}
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-5">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">The problem</legend>
        <Field label="Component" required error={err.component}>
          {(p) => (
            <select {...p} name="component" defaultValue="" className={selectCls}>
              <option value="">Choose…</option>
              {Object.entries(COMPONENT_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="What happened?" required error={err.description} hint="What you noticed, when it started, and what you were doing at the time.">
          {(p) => <Textarea {...p} name="description" maxLength={3000} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Odometer (km)" error={err.odometerKm}>
            {(p) => <Input {...p} name="odometerKm" type="number" inputMode="numeric" min={0} />}
          </Field>
          <Field label="Hours of use" error={err.hours}>
            {(p) => <Input {...p} name="hours" type="number" inputMode="numeric" min={0} />}
          </Field>
        </div>
        <FileUploader purpose="CLAIM_MEDIA" name="media" label="Add photos" hint={uploadHint} accept={accept} maxFiles={6} onBusyChange={setUploading} />
        <p className="text-sm text-steel">Photos only. If a video would help us understand the fault, we&rsquo;ll ask you to send it on WhatsApp after you submit.</p>
      </fieldset>

      <fieldset className="space-y-5">
        <legend className="mb-2 font-display text-2xl font-extrabold italic uppercase">Preferred service time</legend>
        <p className="text-sm text-steel">A preference only. Once the claim is approved, you&rsquo;ll pick an actual slot from live availability.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Preferred date" error={err.preferredDate}>
            {(p) => <Input {...p} name="preferredDate" type="date" min={today || undefined} max={in60 || undefined} />}
          </Field>
          <Field label="Time of day">
            {(p) => (
              <select {...p} name="preferredTime" defaultValue="any" className={selectCls}>
                <option value="any">Any time</option>
                <option value="morning">Morning</option>
                <option value="afternoon">Afternoon</option>
              </select>
            )}
          </Field>
        </div>
      </fieldset>

      <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="assess this warranty claim and contact you about it" error={err.consent} />
      {state.status === "error" && <FormAlert kind="error" title="We couldn't submit the claim">{state.message}</FormAlert>}
      <Button type="submit" size="lg" disabled={pending || uploading}>
        {pending ? "Submitting…" : uploading ? "Waiting for uploads…" : "Submit claim"}
      </Button>
    </form>
  );
}

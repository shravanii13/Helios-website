"use client";

import { useActionState, useState } from "react";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { submitSalesLead, type LeadFormState } from "@/app/(site)/vehicles/configure/actions";
import { DEMO_MODE } from "@/lib/flags";

/** "Talk to sales" lead form, prefilled with the current configuration. */
export function SalesLeadDialog({ v, c, a, summary }: { v: string; c: string; a: string; summary: string }) {
  const [state, action, pending] = useActionState<LeadFormState, FormData>(submitSalesLead, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [consent, setConsent] = useState(false);
  const err = state.status === "error" ? state.errors ?? {} : {};
  const val = state.status === "error" ? state.values ?? {} : {};

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg">
          <MessageSquare aria-hidden="true" /> Talk to sales
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto border-graphite bg-carbon sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-extrabold italic uppercase">Talk to sales</DialogTitle>
          <DialogDescription>
            Your build: <span className="text-bone">{summary}</span>
          </DialogDescription>
        </DialogHeader>

        {state.status === "ok" ? (
          <FormAlert kind="success" title="Thanks, we've got your request">
            Reference {state.ref}. The team will get back to you using the details you gave.
            {DEMO_MODE && " (Concept demo: no one will actually be in touch.)"}
          </FormAlert>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <input type="hidden" name="v" value={v} />
            <input type="hidden" name="c" value={c} />
            <input type="hidden" name="a" value={a} />
            {/* Honeypot: hidden from people and assistive tech, bots fill it. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
              <label>
                Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>

            <Field label="Name" required error={err.name}>
              {(p) => <Input {...p} name="name" autoComplete="name" defaultValue={val.name} />}
            </Field>
            <Field label="Mobile number" required error={err.phone} hint="10-digit Indian mobile.">
              {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={val.phone} />}
            </Field>
            <Field label="Email" required error={err.email}>
              {(p) => <Input {...p} name="email" type="email" autoComplete="email" defaultValue={val.email} />}
            </Field>
            <Field label="Anything you'd like to ask?" error={err.message}>
              {(p) => <Textarea {...p} name="message" maxLength={1000} defaultValue={val.message} />}
            </Field>
            <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="answer this sales enquiry" error={err.consent} />

            {state.status === "error" && <FormAlert kind="error" title="We couldn't send that">{state.message}</FormAlert>}

            <Button type="submit" disabled={pending} className="w-full sm:w-auto">
              {pending ? "Sending…" : "Send to sales"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

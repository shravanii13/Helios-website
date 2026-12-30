"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { requestSignInLink, type SignInState } from "@/app/(site)/account/actions";

export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(requestSignInLink, { status: "idle" });
  const [consent, setConsent] = useState(false);
  const onSubmit = useSubmit(action);
  const errors = state.status === "error" ? state.errors : undefined;

  if (state.status === "sent") {
    return (
      <FormAlert kind="success" title="Check your email">
        If {state.email} can sign in, a link is on its way. It works once and expires in 15 minutes.
      </FormAlert>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {state.status === "error" && <FormAlert kind="error" title={state.message} />}
      <input type="hidden" name="next" value={next} />
      <Field label="Email" required error={errors?.email}>
        {(p) => <Input {...p} type="email" name="email" autoComplete="email" defaultValue={state.status === "error" ? state.values?.email : ""} />}
      </Field>
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <ConsentCheckbox checked={consent} onCheckedChange={setConsent} error={errors?.consent} purpose="sign you in and show your records" />
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Email me a sign-in link"}
      </Button>
    </form>
  );
}

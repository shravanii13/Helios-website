"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormAlert } from "@/components/forms/field";
import { trackOrder } from "@/app/(site)/orders/track/actions";

export function TrackForm() {
  const router = useRouter();
  const [number, setNumber] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await trackOrder({ number, contact });
          if (r.ok) router.push(r.path);
          else setError(r.error);
        });
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Order number" required hint="In your confirmation email, e.g. THR-2612-ABC123.">
          {(p) => <Input {...p} value={number} onChange={(e) => setNumber(e.target.value)} autoCapitalize="characters" spellCheck={false} />}
        </Field>
        <Field label="Email or mobile number" required hint="The one you used when ordering.">
          {(p) => <Input {...p} value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="email" />}
        </Field>
      </div>
      <div aria-live="polite">{error && <FormAlert kind="error" title="No match">{error}</FormAlert>}</div>
      <Button type="submit" disabled={pending}>
        {pending ? "Looking…" : "Track order"}
      </Button>
    </form>
  );
}

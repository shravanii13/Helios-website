"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { submitFinanceLead, type FinanceLeadState } from "@/app/(site)/finance/actions";
import { DEMO_MODE } from "@/lib/flags";

const selectCls =
  "h-11 w-full rounded-sm border border-input bg-black/25 px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";

/**
 * "Get a finance callback" (PROMPT.md §4.9): name, phone, email, preferred
 * option and the build. Nothing else. No income, PAN, Aadhaar or bank details:
 * the lender collects those directly if the customer goes ahead.
 */
export function FinanceCallback({
  options,
  defaultOption,
  build,
  scenario,
}: {
  options: { slug: string; name: string }[];
  defaultOption: string;
  build: { v: string; c: string; a: string; summary: string };
  scenario?: { down: number; months: number; rate: number };
}) {
  const [state, action, pending] = useActionState<FinanceLeadState, FormData>(submitFinanceLead, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [consent, setConsent] = useState(false);
  const [option, setOption] = useState<string | null>(null); // null: follow the calculator
  const err = state.status === "error" ? state.errors ?? {} : {};
  const val = state.status === "error" ? state.values ?? {} : {};

  return (
    <section aria-labelledby="callback-h" className="border-t border-graphite pt-10">
      <h2 id="callback-h" className="text-4xl">
        Get a finance callback
      </h2>
      <p className="mt-2 max-w-2xl text-steel">
        Leave your details and the team will call you about the option you prefer. We only need these four things. We never ask for PAN, Aadhaar, income or bank details here; if you go ahead, the lender
        collects what it needs directly.
      </p>

      {state.status === "ok" ? (
        <div className="mt-6 max-w-2xl">
          <FormAlert kind="success" title="Thanks, we've got your request">
            Reference {state.ref}. We&rsquo;ve emailed you a copy, and the team will call you back.
            {DEMO_MODE && " (Concept demo: no one will actually be in touch.)"}
          </FormAlert>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-6 grid max-w-3xl gap-5 sm:grid-cols-2">
          <input type="hidden" name="v" value={build.v} />
          <input type="hidden" name="c" value={build.c} />
          <input type="hidden" name="a" value={build.a} />
          {scenario && (
            <>
              <input type="hidden" name="down" value={scenario.down} />
              <input type="hidden" name="months" value={scenario.months} />
              <input type="hidden" name="rate" value={scenario.rate} />
            </>
          )}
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
          <Field label="Preferred option" required error={err.option}>
            {(p) => (
              <select {...p} name="option" className={selectCls} value={option ?? defaultOption} onChange={(e) => setOption(e.target.value)}>
                {options.map((o) => (
                  <option key={o.slug} value={o.slug}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <p className="text-sm text-steel sm:col-span-2">
            Your build: <span className="text-bone">{build.summary}</span>
          </p>
          <div className="sm:col-span-2">
            <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="call you back about finance for this build" error={err.consent} />
          </div>
          {state.status === "error" && (
            <div className="sm:col-span-2">
              <FormAlert kind="error" title="We couldn't send that">
                {state.message}
              </FormAlert>
            </div>
          )}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Request a callback"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

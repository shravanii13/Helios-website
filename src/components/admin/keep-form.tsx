"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/components/forms/use-submit";

/** An admin form that keeps what was typed when the server rejects it. */
export function KeepForm({
  action,
  back,
  hidden = {},
  submit,
  label,
  className,
  children,
}: {
  action: (prev: { error?: string }, fd: FormData) => Promise<{ error?: string }>;
  back: string;
  hidden?: Record<string, string>;
  submit: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  const onSubmit = useSubmit(dispatch);
  return (
    <form onSubmit={onSubmit} className={className} aria-label={label}>
      <input type="hidden" name="_back" value={back} />
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <div className="col-span-full space-y-3">
        {state.error && (
          <p role="alert" className="border-l-4 border-gt-red-bright bg-carbon p-3">
            {state.error}
          </p>
        )}
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : submit}
        </Button>
      </div>
    </form>
  );
}

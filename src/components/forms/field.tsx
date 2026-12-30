"use client";

import { useId, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "cn";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

export type ControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
};

/**
 * Label + control + hint + error, wired for screen readers. The control is a
 * render prop so any input (shadcn Input, Select trigger, custom slider) gets
 * the same id / aria-describedby / aria-invalid.
 */
export function Field({
  label,
  hint,
  error,
  required,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  className?: string;
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id} className="text-sm font-medium text-bone">
        {label}
        {required ? (
          <span className="ml-1 text-helios-yellow" aria-hidden="true">
            *
          </span>
        ) : (
          <span className="ml-1 font-normal text-steel">(optional)</span>
        )}
      </Label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined, "aria-required": required ? true : undefined })}
      {hint && (
        <p id={hintId} className="text-sm text-steel">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-destructive">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * DPDP consent checkbox (PROMPT.md §0): required on every form, linked to the
 * privacy policy, never pre-ticked.
 */
export function ConsentCheckbox({
  checked,
  onCheckedChange,
  error,
  purpose = "handle this request",
  name = "consent",
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  error?: string;
  purpose?: string;
  name?: string;
}) {
  const id = useId();
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          name={name}
          checked={checked}
          onCheckedChange={(v) => onCheckedChange(v === true)}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          aria-required
          className="mt-0.5"
        />
        <Label htmlFor={id} className="block text-sm font-normal leading-relaxed text-bone">
          I agree to Team Helios Racing using these details to {purpose}, as set out in the{" "}
          <Link href="/legal/privacy" target="_blank" rel="noopener" className="underline decoration-helios-yellow underline-offset-2">
            Privacy Policy<span className="sr-only"> (opens in a new tab)</span>
          </Link>
          .
        </Label>
      </div>
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 pl-8 text-sm text-destructive">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

/** Success / failure banner for forms. Errors use role="alert", success role="status". */
export function FormAlert({ kind, title, children }: { kind: "success" | "error"; title: string; children?: ReactNode }) {
  const ok = kind === "success";
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return (
    <div
      role={ok ? "status" : "alert"}
      className={cn(
        "flex gap-3 border-l-4 bg-carbon p-4",
        ok ? "border-ok-green" : "border-gt-red-bright",
      )}
    >
      <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", ok ? "text-ok-green" : "text-gt-red-bright")} />
      <div className="space-y-1">
        <p className="font-semibold">{title}</p>
        {children && <div className="text-sm text-steel">{children}</div>}
      </div>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormAlert } from "@/components/forms/field";
import { checkWarranty, type StatusResult } from "@/app/(site)/warranty/actions";

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** VIN + registered phone → cover per component with expiry dates (PROMPT.md §4.6). */
export function StatusForm() {
  const params = useSearchParams();
  const [vin, setVin] = useState(params.get("vin") ?? "");
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<StatusResult | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-8">
      <form
        noValidate
        className="grid gap-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => setResult(await checkWarranty({ vin, phone })));
        }}
      >
        <Field label="Chassis / VIN number" required>
          {(p) => <Input {...p} value={vin} onChange={(e) => setVin(e.target.value)} autoCapitalize="characters" spellCheck={false} />}
        </Field>
        <Field label="Registered mobile number" required>
          {(p) => <Input {...p} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />}
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Check cover"}
        </Button>
      </form>

      <div aria-live="polite">
        {result && !result.ok && <FormAlert kind="error" title="No match">{result.error}</FormAlert>}
        {result?.ok && (
          <section aria-labelledby="cover-result" className="space-y-4">
            <h2 id="cover-result" className="text-3xl">
              Cover for {result.vin}
            </h2>
            <p className="text-sm text-steel">
              {result.variant} · purchased {dateFmt.format(new Date(result.purchaseDate))}
            </p>
            <ul className="divide-y divide-graphite border-y border-graphite">
              {result.cover.map((c) => (
                <li key={c.title} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="flex items-center gap-2">
                    {!c.expires ? <HelpCircle aria-hidden="true" className="size-5 text-steel" /> : c.active ? <CheckCircle2 aria-hidden="true" className="size-5 text-ok-green" /> : <XCircle aria-hidden="true" className="size-5 text-steel" />}
                    <span className="font-semibold">{c.title}</span>
                  </span>
                  <span className={cn("text-sm", c.active ? "text-bone" : "text-steel")}>
                    {c.expires ? `${c.active ? "Covered until" : "Ended"} ${dateFmt.format(new Date(c.expires))}` : "Duration to be confirmed"}
                    {c.active && c.limits && <span className="block text-xs text-steel">{c.limits}</span>}
                  </span>
                </li>
              ))}
            </ul>
            <Button asChild>
              <Link href={`/warranty/claim?vin=${encodeURIComponent(result.vin)}`}>Raise a claim</Link>
            </Button>
          </section>
        )}
      </div>
    </div>
  );
}

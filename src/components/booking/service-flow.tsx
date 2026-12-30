"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { useOnActionResult } from "@/components/forms/use-action-result";
import { releaseHoldAction } from "@/app/(site)/booking-actions";
import { FileUploader } from "@/components/forms/file-uploader";
import { SlotPicker, slotLabel, type HeldSlot } from "./slot-picker";
import { StepNav } from "./step-nav";
import { OptionCard } from "./test-ride-flow";
import { bookService, warrantyHint } from "@/app/(site)/service/actions";
import type { BookFormState } from "@/app/(site)/test-ride/actions";
import { formatINR } from "@/lib/money";
import { emailField, nameField, phoneField } from "@/lib/validation";

type ServiceOpt = { slug: string; name: string; description: string; durationMinutes: number; pricePaise: number | null; warrantyEligible: boolean };
type Opt = { id: string; name: string; address: string };
type VariantOpt = { slug: string; name: string };

const STEPS = ["Vehicle", "Services", "Issue", "Date & time", "Your details", "Confirm"];
const hours = (m: number) => `${Math.round((m / 60) * 10) / 10} h`;

/** /service booking flow (PROMPT.md §4.5). */
export function ServiceFlow({ services, locations, variants, accept, uploadHint }: { services: ServiceOpt[]; locations: Opt[]; variants: VariantOpt[]; accept: string; uploadHint: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [state, action, pending] = useActionState<BookFormState, FormData>(bookService, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"vin" | "bring">(params.get("vin") ? "vin" : "vin");
  const [vin, setVin] = useState(params.get("vin") ?? "");
  const [variant, setVariant] = useState("");
  const [chosen, setChosen] = useState<string[]>(params.get("service") ? [params.get("service")!] : []);
  const [issue, setIssue] = useState("");
  const [location, setLocation] = useState(locations.length === 1 ? locations[0].id : "");
  const [slot, setSlot] = useState<HeldSlot | null>(null);
  const [d, setD] = useState({ name: "", phone: "", email: "" });
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [hint, setHint] = useState<{ key: string; value: boolean } | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const err = { ...(state.status === "error" ? state.errors ?? {} : {}), ...local };

  const picked = services.filter((s) => chosen.includes(s.slug));
  const minutes = Math.max(30, picked.reduce((n, s) => n + s.durationMinutes, 0));
  const price = picked.some((s) => s.pricePaise === null) ? null : picked.reduce((n, s) => n + (s.pricePaise ?? 0), 0);

  useEffect(() => {
    if (state.status === "ok") router.push(state.url);
  }, [state, router]);
  // A lost slot sends the customer back to the date & time step.
  useOnActionResult(state, (s) => s.status === "error" && s.errors?.start && setStep(3));

  // A different location or set of services changes the booking's length: release the hold.
  const clearSlot = () => {
    if (slot) void releaseHoldAction(slot.holdToken);
    setSlot(null);
  };

  // Warranty hint once a VIN and a warranty-eligible service are chosen.
  const hintKey = mode === "vin" && vin.trim().length >= 5 && picked.some((s) => s.warrantyEligible) ? `${vin}|${chosen.join(",")}` : null;
  useEffect(() => {
    if (!hintKey) return;
    const t = setTimeout(() => warrantyHint(vin, chosen).then((h) => setHint({ key: hintKey, value: h })), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute when VIN or selection changes
  }, [hintKey]);
  const showHint = hintKey !== null && hint?.key === hintKey && hint.value;

  function next() {
    const e: Record<string, string> = {};
    if (step === 0 && mode === "vin") {
      if (!/^[A-Z0-9-]{5,20}$/.test(vin.trim().toUpperCase().replace(/\s+/g, ""))) e.vin = "Enter the chassis / VIN number (5–20 letters and digits).";
      if (!variant) e.variant = "Choose the variant.";
    }
    if (step === 1 && !chosen.length) e.services = "Choose at least one service.";
    if (step === 2 && uploading) e.photos = "Wait for the photos to finish uploading.";
    if (step === 3 && !slot) e.start = "Choose a date and time.";
    if (step === 4) {
      for (const [k, schema] of [["name", nameField], ["phone", phoneField], ["email", emailField]] as const) {
        const r = schema.safeParse(d[k]);
        if (!r.success) e[k] = r.error.issues[0].message;
      }
    }
    setLocal(e);
    if (!Object.keys(e).length) {
      setStep((s) => s + 1);
      requestAnimationFrame(() => document.getElementById("flow-step")?.focus());
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <StepNav steps={STEPS} current={step} onGo={setStep} label="Service booking steps" />
      {Object.entries({ vehicleMode: mode, vin, variant, services: chosen.join(","), issue, location, start: slot?.start ?? "", holdToken: slot?.holdToken ?? "" }).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <section id="flow-step" tabIndex={-1} aria-label={STEPS[step]} className="outline-none">
        <div hidden={step !== 0} className="space-y-5">
          <fieldset>
            <legend className="mb-4 font-display text-3xl font-extrabold italic uppercase">Your vehicle</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <OptionCard name="mode" checked={mode === "vin"} onChange={() => setMode("vin")}>
                <span className="font-semibold">I have the chassis / VIN number</span>
                <span className="block text-sm text-steel">Lets us check warranty and history.</span>
              </OptionCard>
              <OptionCard name="mode" checked={mode === "bring"} onChange={() => setMode("bring")}>
                <span className="font-semibold">I&rsquo;ll bring it</span>
                <span className="block text-sm text-steel">We&rsquo;ll read the number at the workshop.</span>
              </OptionCard>
            </div>
          </fieldset>
          <div className="grid gap-5 sm:grid-cols-2">
            {mode === "vin" && (
              <Field label="Chassis / VIN number" required error={err.vin} hint="On the frame plate and on your invoice.">
                {(p) => <Input {...p} value={vin} onChange={(e) => setVin(e.target.value)} autoCapitalize="characters" spellCheck={false} />}
              </Field>
            )}
            <Field label="Variant" required={mode === "vin"} error={err.variant}>
              {(p) => (
                <select {...p} value={variant} onChange={(e) => setVariant(e.target.value)} className="h-11 w-full rounded-sm border border-input bg-black/25 px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]">
                  <option value="">{mode === "vin" ? "Choose…" : "Not sure"}</option>
                  {variants.map((v) => (
                    <option key={v.slug} value={v.slug}>
                      {v.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        </div>

        <div hidden={step !== 1} className="space-y-4">
          <fieldset>
            <legend className="mb-4 font-display text-3xl font-extrabold italic uppercase">What do you need?</legend>
            <div className="space-y-3">
              {services.map((s) => (
                <OptionCard key={s.slug} type="checkbox" name="svc" checked={chosen.includes(s.slug)} onChange={() => { clearSlot(); setChosen((c) => (c.includes(s.slug) ? c.filter((x) => x !== s.slug) : [...c, s.slug])); }}>
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold">
                      {s.name}
                    </span>
                    <span className="font-hud text-sm">
                      {hours(s.durationMinutes)} · {s.pricePaise === null ? "On inspection" : formatINR(s.pricePaise)}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm text-steel">{s.description}</span>
                </OptionCard>
              ))}
            </div>
            {err.services && <p className="mt-3 text-sm text-destructive">{err.services}</p>}
          </fieldset>
          {picked.length > 0 && (
            <p className="border-l-4 border-helios-yellow bg-carbon p-3 text-sm">
              Estimate: about <strong>{hours(minutes)}</strong> · <strong>{price === null ? "price on inspection" : formatINR(price)}</strong>{" "}
              <span className="text-steel">(indicative; anything priced on inspection is quoted before we start)</span>
            </p>
          )}
          {showHint && (
            <div className="flex gap-3 border border-ok-green/60 bg-carbon p-3 text-sm" role="status">
              <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-ok-green" />
              <p>
                <strong>May be covered under warranty.</strong> If this is a fault, you can{" "}
                <Link href={`/warranty/claim?vin=${encodeURIComponent(vin)}`} className="underline decoration-helios-yellow underline-offset-2">
                  raise a warranty claim
                </Link>{" "}
                instead.
              </p>
            </div>
          )}
        </div>

        <div hidden={step !== 2} className="space-y-5">
          <h2 className="text-3xl">Tell us about it</h2>
          <Field label="What's going on?" hint="Symptoms, when it started, anything you've noticed. Optional for routine services." error={err.issue}>
            {(p) => <Textarea {...p} value={issue} onChange={(e) => setIssue(e.target.value)} maxLength={2000} />}
          </Field>
          <FileUploader purpose="SERVICE_PHOTO" name="photos" label="Add photos" hint={uploadHint} accept={accept} maxFiles={5} onBusyChange={setUploading} />
          {err.photos && <p className="text-sm text-destructive">{err.photos}</p>}
        </div>

        <div hidden={step !== 3} className="space-y-5">
          <h2 className="text-3xl">Pick a slot</h2>
          {locations.length > 1 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {locations.map((l) => (
                <OptionCard key={l.id} name="loc" checked={location === l.id} onChange={() => { setLocation(l.id); clearSlot(); }}>
                  <span className="font-semibold">{l.name}</span>
                  <span className="block text-sm text-steel">{l.address}</span>
                </OptionCard>
              ))}
            </div>
          )}
          {locations.length === 1 && <p className="text-sm text-steel">{locations[0].name}, {locations[0].address}</p>}
          <p className="text-sm text-steel">Your booking needs about {hours(minutes)} of workshop time. We&rsquo;ll confirm your slot with you.</p>
          {location && step >= 3 && chosen.length > 0 && <SlotPicker query={{ kind: "SERVICE", location, services: chosen.join(",") }} value={slot} onChange={setSlot} />}
          {err.start && <p className="text-sm text-destructive">{err.start}</p>}
        </div>

        <div hidden={step !== 4} className="space-y-5">
          <h2 className="text-3xl">Your details</h2>
          <Field label="Full name" required error={err.name}>
            {(p) => <Input {...p} name="name" autoComplete="name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Mobile number" required error={err.phone}>
              {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} />}
            </Field>
            <Field label="Email" required error={err.email}>
              {(p) => <Input {...p} name="email" type="email" autoComplete="email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} />}
            </Field>
          </div>
        </div>

        <div hidden={step !== 5} className="space-y-6">
          <h2 className="text-3xl">Check and confirm</h2>
          <dl className="divide-y divide-graphite border-y border-graphite text-sm">
            <Row k="Vehicle" v={mode === "vin" ? `${vin.toUpperCase()}${variant ? ` · ${variants.find((v) => v.slug === variant)?.name}` : ""}` : "I'll bring it"} />
            <Row k="Services" v={picked.map((s) => s.name).join(", ")} />
            <Row k="Estimate" v={`About ${hours(minutes)} · ${price === null ? "on inspection" : formatINR(price)}`} />
            <Row k="When" v={slot ? `${slotLabel(slot.start)} IST` : "—"} />
            <Row k="Contact" v={`${d.name} · ${d.phone} · ${d.email}`} />
          </dl>
          <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="carry out this service booking and contact you about it" error={err.consent} />
          {state.status === "error" && <FormAlert kind="error" title="We couldn't book that">{state.message}</FormAlert>}
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? "Booking…" : "Confirm service booking"}
          </Button>
        </div>
      </section>

      {step < 5 && (
        <div className="flex justify-between gap-4 border-t border-graphite pt-6">
          {step > 0 ? (
            <Button type="button" variant="ghost" onClick={() => setStep(step - 1)}>
              ← Back
            </Button>
          ) : (
            <span />
          )}
          <Button type="button" onClick={next}>
            Next: {STEPS[step + 1]}
          </Button>
        </div>
      )}
    </form>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 py-3">
      <dt className="text-steel">{k}</dt>
      <dd className="break-words">{v}</dd>
    </div>
  );
}

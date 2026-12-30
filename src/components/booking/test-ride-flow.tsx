"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MapPin } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { useOnActionResult } from "@/components/forms/use-action-result";
import { releaseHoldAction } from "@/app/(site)/booking-actions";
import { SlotPicker, slotLabel, type HeldSlot } from "./slot-picker";
import { StepNav } from "./step-nav";
import { bookTestRide, type BookFormState } from "@/app/(site)/test-ride/actions";
import { emailField, nameField, phoneField } from "@/lib/validation";

type VariantOpt = { slug: string; name: string; tagline: string };
type LocationOpt = { id: string; name: string; address: string };

const STEPS = ["Variant", "Location", "Date & time", "Your details", "Confirm"];
const EXPERIENCE = [
  ["first", "First time off-road"],
  ["some", "Some off-road or ATV riding"],
  ["lots", "Lots: I race or ride regularly"],
] as const;

/** /test-ride booking flow (PROMPT.md §4.4): variant → location → date & time → details → consent & confirm. */
export function TestRideFlow({ variants, locations }: { variants: VariantOpt[]; locations: LocationOpt[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [state, action, pending] = useActionState<BookFormState, FormData>(bookTestRide, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [step, setStep] = useState(0);
  const [variant, setVariant] = useState(variants.find((v) => v.slug === params.get("variant"))?.slug ?? "");
  const [location, setLocation] = useState(locations.length === 1 ? locations[0].id : "");
  const [slot, setSlot] = useState<HeldSlot | null>(null);
  const [d, setD] = useState({ name: "", phone: "", email: "", experience: "", adult: false, licence: false });
  const [consent, setConsent] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});

  const server = state.status === "error" ? state.errors ?? {} : {};
  const err = { ...server, ...local };

  useEffect(() => {
    if (state.status === "ok") router.push(state.url);
  }, [state, router]);
  // A lost slot sends the customer back to the date & time step.
  useOnActionResult(state, (s) => s.status === "error" && s.errors?.start && setStep(2));

  // Changing location makes the held slot meaningless: release it now.
  const clearSlot = () => {
    if (slot) void releaseHoldAction(slot.holdToken);
    setSlot(null);
  };

  function next() {
    const e: Record<string, string> = {};
    if (step === 0 && !variant) e.variant = "Choose a variant.";
    if (step === 1 && !location) e.location = "Choose a location.";
    if (step === 2 && !slot) e.start = "Choose a date and time.";
    if (step === 3) {
      const n = nameField.safeParse(d.name);
      const p = phoneField.safeParse(d.phone);
      const m = emailField.safeParse(d.email);
      if (!n.success) e.name = n.error.issues[0].message;
      if (!p.success) e.phone = p.error.issues[0].message;
      if (!m.success) e.email = m.error.issues[0].message;
      if (!d.experience) e.experience = "Tell us your riding experience.";
      if (!d.adult) e.adult = "Riders must be 18 or over.";
      if (!d.licence) e.licence = "A valid driving licence is required. We check it on arrival.";
    }
    setLocal(e);
    if (!Object.keys(e).length) {
      setStep((s) => s + 1);
      requestAnimationFrame(() => document.getElementById("flow-step")?.focus());
    }
  }

  const v = variants.find((x) => x.slug === variant);
  const loc = locations.find((x) => x.id === location);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <StepNav steps={STEPS} current={step} onGo={setStep} label="Test ride booking steps" />
      <input type="hidden" name="variant" value={variant} />
      <input type="hidden" name="location" value={location} />
      <input type="hidden" name="start" value={slot?.start ?? ""} />
      <input type="hidden" name="holdToken" value={slot?.holdToken ?? ""} />
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <section id="flow-step" tabIndex={-1} aria-label={STEPS[step]} className="outline-none">
        {/* 1. Variant */}
        <div hidden={step !== 0}>
          <fieldset>
            <legend className="mb-4 font-display text-3xl font-extrabold italic uppercase">Which Helios would you like to ride?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {variants.map((x) => (
                <OptionCard key={x.slug} name="variant-choice" checked={variant === x.slug} onChange={() => setVariant(x.slug)}>
                  <span className="block font-display text-xl font-extrabold italic uppercase">{x.name}</span>
                  <span className="mt-1 block text-sm text-steel">{x.tagline}</span>
                </OptionCard>
              ))}
            </div>
            {err.variant && <p className="mt-3 text-sm text-destructive">{err.variant}</p>}
          </fieldset>
        </div>

        {/* 2. Location */}
        <div hidden={step !== 1}>
          <fieldset>
            <legend className="mb-4 font-display text-3xl font-extrabold italic uppercase">Where?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {locations.map((x) => (
                <OptionCard key={x.id} name="location-choice" checked={location === x.id} onChange={() => { setLocation(x.id); clearSlot(); }}>
                  <span className="flex items-center gap-2 font-semibold">
                    <MapPin aria-hidden="true" className="size-4 text-helios-yellow" /> {x.name}
                  </span>
                  <span className="mt-1 block text-sm text-steel">{x.address}</span>
                </OptionCard>
              ))}
            </div>
            {err.location && <p className="mt-3 text-sm text-destructive">{err.location}</p>}
          </fieldset>
        </div>

        {/* 3. Date & time */}
        <div hidden={step !== 2}>
          <h2 className="mb-4 text-3xl">Pick a date and time</h2>
          {location && step >= 2 && <SlotPicker query={{ kind: "TEST_RIDE", location }} value={slot} onChange={setSlot} />}
          {err.start && <p className="mt-3 text-sm text-destructive">{err.start}</p>}
        </div>

        {/* 4. Details */}
        <div hidden={step !== 3} className="space-y-5">
          <h2 className="text-3xl">Your details</h2>
          <Field label="Full name" required error={err.name}>
            {(p) => <Input {...p} name="name" autoComplete="name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Mobile number" required error={err.phone} hint="10-digit Indian mobile.">
              {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} />}
            </Field>
            <Field label="Email" required error={err.email} hint="We'll send the confirmation and calendar invite here.">
              {(p) => <Input {...p} name="email" type="email" autoComplete="email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} />}
            </Field>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">
              Riding experience <span className="text-helios-yellow" aria-hidden="true">*</span>
            </legend>
            <div className="space-y-2">
              {EXPERIENCE.map(([value, text]) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input type="radio" name="experience" value={value} checked={d.experience === value} onChange={() => setD({ ...d, experience: value })} className="size-5 accent-[var(--helios-yellow)]" />
                  {text}
                </label>
              ))}
            </div>
            {err.experience && <p className="mt-1 text-sm text-destructive">{err.experience}</p>}
          </fieldset>
          <div className="space-y-3">
            <Tick id="adult" name="adult" checked={d.adult} onChange={(c) => setD({ ...d, adult: c })} error={err.adult}>
              The rider is 18 or over.
            </Tick>
            <Tick id="licence" name="licence" checked={d.licence} onChange={(c) => setD({ ...d, licence: c })} error={err.licence}>
              The rider holds a valid driving licence and will bring it. (We check it in person; we never ask for the number.)
            </Tick>
          </div>
        </div>

        {/* 5. Consent & confirm */}
        <div hidden={step !== 4} className="space-y-6">
          <h2 className="text-3xl">Check and confirm</h2>
          <dl className="divide-y divide-graphite border-y border-graphite text-sm">
            <Row k="Variant" v={v?.name ?? "—"} />
            <Row k="Where" v={loc ? `${loc.name}, ${loc.address}` : "—"} />
            <Row k="When" v={slot ? `${slotLabel(slot.start)} IST` : "—"} />
            <Row k="Rider" v={`${d.name} · ${d.phone} · ${d.email}`} />
          </dl>
          <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="arrange this test ride and send related messages" error={err.consent} />
          {state.status === "error" && <FormAlert kind="error" title="We couldn't book that">{state.message}</FormAlert>}
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? "Booking…" : "Confirm test ride"}
          </Button>
        </div>
      </section>

      {step < 4 && (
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
    <div className="grid grid-cols-[7rem_1fr] gap-3 py-3">
      <dt className="text-steel">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function Tick({ id, name, checked, onChange, error, children }: { id: string; name: string; checked: boolean; onChange: (c: boolean) => void; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-start gap-3">
        <Checkbox id={id} name={name} checked={checked} onCheckedChange={(c) => onChange(c === true)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} className="mt-0.5" />
        <Label htmlFor={id} className="text-sm font-normal leading-relaxed">
          {children}
        </Label>
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-1 pl-8 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function OptionCard({ name, checked, onChange, children, type = "radio" }: { name: string; checked: boolean; onChange: () => void; children: React.ReactNode; type?: "radio" | "checkbox" }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]",
        checked ? "border-helios-yellow bg-helios-yellow/[0.06]" : "border-graphite bg-carbon hover:border-bone/50",
      )}
    >
      <input type={type} name={name} checked={checked} onChange={onChange} className="mt-1 size-5 shrink-0 accent-[var(--helios-yellow)]" />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

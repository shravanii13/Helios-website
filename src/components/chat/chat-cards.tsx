"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { site } from "@data/site";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";
import { useSubmit } from "@/components/forms/use-submit";
import { bookTestRide, type BookFormState } from "@/app/(site)/test-ride/actions";
import { bookService } from "@/app/(site)/service/actions";
import { submitHandoff, type HandoffState } from "@/app/(site)/chat-actions";
import type { ChatCard } from "@/lib/chat/tools";

/** A form sent while the server can't be reached: say so in the form, rather than breaking the page. */
const orOffline =
  <S,>(action: (prev: Awaited<S>, fd: FormData) => Promise<S>, message: string) =>
  async (prev: Awaited<S>, fd: FormData) => {
    try {
      return await action(prev, fd);
    } catch (e) {
      if (e instanceof TypeError) return { status: "error" as const, message };
      throw e;
    }
  };
const send = orOffline(submitHandoff, "We couldn't reach our server. Please try again in a minute, or email us.");
const NOT_BOOKED = "We couldn't reach our server, so we don't know if this was booked. Check your email before trying again.";
const sendRide = orOffline(bookTestRide, NOT_BOOKED);
const sendService = orOffline(bookService, NOT_BOOKED);

const linkClass = "underline decoration-helios-yellow underline-offset-4";
const box = "space-y-3 border border-graphite bg-asphalt p-3";
const select = "min-h-11 w-full border border-graphite bg-carbon px-3 text-sm";

export function Card({ card, onNavigate }: { card: ChatCard; onNavigate: () => void }) {
  if (card.type === "link")
    return (
      <Link href={card.href} onClick={onNavigate} className={`${linkClass} mr-4 inline-block min-h-6 text-sm`}>
        {card.label} →
      </Link>
    );
  if (card.type === "booking") return <BookingCard card={card} onNavigate={onNavigate} />;
  return <HandoffCard summary={card.summary} />;
}

/** The customer checks the details, ticks the boxes and taps confirm. The bot never books. */
function BookingCard({ card, onNavigate }: { card: Extract<ChatCard, { type: "booking" }>; onNavigate: () => void }) {
  const ride = card.kind === "TEST_RIDE";
  const [state, action, pending] = useActionState<BookFormState, FormData>(ride ? sendRide : sendService, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [consent, setConsent] = useState(false);
  const err = state.status === "error" ? (state.errors ?? {}) : {};

  if (state.status === "ok")
    return (
      <FormAlert kind="success" title="Booked">
        <Link href={state.url} onClick={onNavigate} className={linkClass}>
          View your booking
        </Link>
      </FormAlert>
    );
  return (
    <form onSubmit={onSubmit} noValidate aria-label="Confirm your booking" className={box}>
      <p className="font-semibold">
        {ride ? "Test ride" : "Service"}: {card.label}
      </p>
      <input type="hidden" name="location" value={card.location} />
      <input type="hidden" name="start" value={card.start} />
      <input type="hidden" name="holdToken" value="" />
      <input type="hidden" name="website" value="" />
      {ride ? (
        <>
          <Field label="Variant" required error={err.variant}>
            {(p) => (
              <select {...p} name="variant" defaultValue={card.variant ?? ""} className={select}>
                <option value="">Choose…</option>
                {card.variants?.map((v) => (
                  <option key={v.slug} value={v.slug}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Riding experience" required error={err.experience}>
            {(p) => (
              <select {...p} name="experience" defaultValue="" className={select}>
                <option value="">Choose…</option>
                <option value="first">First time off-road</option>
                <option value="some">Some off-road riding</option>
                <option value="lots">I ride or race regularly</option>
              </select>
            )}
          </Field>
        </>
      ) : (
        <>
          <input type="hidden" name="vehicleMode" value="bring" />
          <input type="hidden" name="services" value={card.services?.join(",") ?? ""} />
        </>
      )}
      <Field label="Full name" required error={err.name}>
        {(p) => <Input {...p} name="name" autoComplete="name" defaultValue={card.name} />}
      </Field>
      <Field label="Mobile number" required error={err.phone}>
        {(p) => <Input {...p} name="phone" type="tel" autoComplete="tel" defaultValue={card.phone} />}
      </Field>
      <Field label="Email" required error={err.email}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" defaultValue={card.email} />}
      </Field>
      {ride && (
        <>
          <Tick name="adult" error={err.adult}>
            The rider is 18 or over.
          </Tick>
          <Tick name="licence" error={err.licence}>
            The rider holds a valid driving licence and will bring it.
          </Tick>
        </>
      )}
      <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="arrange this booking and send related messages" error={err.consent} />
      {state.status === "error" && (
        <FormAlert kind="error" title="Not booked">
          {state.message}
        </FormAlert>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Booking…" : "Confirm booking"}
      </Button>
      <p className="text-xs text-steel">
        Or{" "}
        <Link href={card.href} onClick={onNavigate} className={linkClass}>
          use the full form
        </Link>
        .
      </p>
    </form>
  );
}

function Tick({ name, error, children }: { name: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name={name} className="mt-0.5 size-5 shrink-0 accent-[var(--helios-yellow)]" />
        <span>{children}</span>
      </label>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  );
}

export function HandoffCard({ summary }: { summary: string }) {
  const [state, action, pending] = useActionState<HandoffState, FormData>(send, { status: "idle" });
  const onSubmit = useSubmit(action);
  const [consent, setConsent] = useState(false);
  const err = state.status === "error" ? (state.errors ?? {}) : {};
  const direct = (
    <p className="text-xs text-steel">
      Or reach the team directly:{" "}
      <a href={`mailto:${site.email}`} className={linkClass}>
        {site.email}
      </a>
      {site.whatsapp && (
        <>
          {" · "}
          <a href={`https://wa.me/${site.whatsapp}`} target="_blank" rel="noopener noreferrer" className={linkClass}>
            WhatsApp
          </a>
        </>
      )}
    </p>
  );
  if (state.status === "ok")
    return (
      <div className={box}>
        <FormAlert kind="success" title="Sent to the team">
          Your reference is {state.ref}. Someone will get back to you.
        </FormAlert>
        {direct}
      </div>
    );
  return (
    <form onSubmit={onSubmit} noValidate aria-label="Ask a person" className={box}>
      <p className="font-semibold">Ask a person</p>
      <input type="hidden" name="website" value="" />
      <Field label="Your name" required error={err.name}>
        {(p) => <Input {...p} name="name" autoComplete="name" />}
      </Field>
      <Field label="Email" error={err.email} hint="Email or mobile, whichever you prefer.">
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" />}
      </Field>
      <Field label="Mobile number" error={err.phone}>
        {(p) => <Input {...p} name="phone" type="tel" autoComplete="tel" />}
      </Field>
      <Field label="What you need" required error={err.summary}>
        {(p) => <Textarea {...p} name="summary" rows={3} defaultValue={summary} />}
      </Field>
      <ConsentCheckbox checked={consent} onCheckedChange={setConsent} purpose="contact you about this question" error={err.consent} />
      {state.status === "error" && (
        <FormAlert kind="error" title="Not sent">
          {state.message}
        </FormAlert>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send to the team"}
      </Button>
      {direct}
    </form>
  );
}

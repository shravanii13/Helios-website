"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "cn";
import { holdSlotAction } from "@/app/(site)/booking-actions";
import { FormAlert } from "@/components/forms/field";

export type SlotQueryInput = { kind: "TEST_RIDE" | "SERVICE" | "WARRANTY"; location: string; services?: string; booking?: string };
export type HeldSlot = { start: string; holdToken: string; expiresAt: string; minutes: number };
type Slot = { start: string; label: string; free: number };

const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const longFmt = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dayLabel = (iso: string) => dayFmt.format(new Date(`${iso}T12:00:00+05:30`));
export const slotLabel = (start: string) => longFmt.format(new Date(start));

/**
 * Date → time picker with live availability, shared by every booking flow.
 * Choosing a time places a 10-minute hold so nobody else can take it while the
 * customer finishes the form; choosing another releases the previous hold.
 *
 * When what is being booked changes (location, service types), the parent
 * releases the hold and clears `value`; holds otherwise just expire.
 * Fetched data is keyed by its query, so stale results are never shown.
 */
export function SlotPicker({ query, value, onChange }: { query: SlotQueryInput; value: HeldSlot | null; onChange: (v: HeldSlot | null) => void }) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v) as [string, string][]).toString();
  const [daysFor, setDaysFor] = useState<{ qs: string; days: string[] } | null>(null);
  const [day, setDay] = useState<string | null>(value ? new Date(value.start).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : null);
  const [refresh, setRefresh] = useState(0);
  const slotKey = day ? `${qs}|${day}|${refresh}` : null;
  const [slotsFor, setSlotsFor] = useState<{ key: string; slots: Slot[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const days = daysFor?.qs === qs ? daysFor.days : null;
  const slots = slotKey && slotsFor?.key === slotKey ? slotsFor.slots : null;

  useEffect(() => {
    let off = false;
    fetch(`/api/slots?${qs}`)
      .then((r) => r.json())
      .then((d) => !off && setDaysFor({ qs, days: d.days ?? [] }))
      .catch(() => !off && setDaysFor({ qs, days: [] }));
    return () => {
      off = true;
    };
  }, [qs]);

  useEffect(() => {
    if (!slotKey || !day) return;
    let off = false;
    fetch(`/api/slots?${qs}&date=${day}`)
      .then((r) => r.json())
      .then((x) => !off && setSlotsFor({ key: slotKey, slots: x.slots ?? [] }))
      .catch(() => !off && setSlotsFor({ key: slotKey, slots: [] }));
    return () => {
      off = true;
    };
  }, [slotKey, qs, day]);

  async function pick(start: string) {
    setBusy(start);
    setError(null);
    const r = await holdSlotAction({ ...query, start, release: value?.holdToken ?? null });
    setBusy(null);
    if (r.ok) onChange({ start, holdToken: r.holdToken, expiresAt: r.expiresAt, minutes: r.minutes });
    else {
      setError(r.error);
      onChange(null);
      setRefresh((n) => n + 1); // reload times so the taken slot shows as full
    }
  }

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="hud-label mb-3 text-steel">Date</legend>
        {days === null ? (
          <p className="inline-flex items-center gap-2 text-sm text-steel">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" /> Checking availability…
          </p>
        ) : days.length === 0 ? (
          <p className="text-sm text-steel">No dates are open for booking right now. Please check back soon or contact us.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {days.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === day}
                onClick={() => setDay(d)}
                className={cn(
                  "min-h-11 border px-3 text-sm",
                  d === day ? "border-helios-yellow bg-helios-yellow font-semibold text-asphalt" : "border-graphite bg-carbon hover:border-bone/60",
                )}
              >
                {dayLabel(d)}
              </button>
            ))}
          </div>
        )}
      </fieldset>

      {day && (
        <fieldset>
          <legend className="hud-label mb-3 text-steel">Time on {dayLabel(day)} (IST)</legend>
          {slots === null ? (
            <p className="inline-flex items-center gap-2 text-sm text-steel">
              <Loader2 aria-hidden="true" className="size-4 animate-spin" /> Loading times…
            </p>
          ) : slots.filter((s) => s.free > 0).length === 0 ? (
            <p className="text-sm text-steel">That day just filled up. Please choose another date.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {slots.map((s) => {
                const chosen = value?.start === s.start;
                return (
                  <button
                    key={s.start}
                    type="button"
                    disabled={s.free === 0 || busy !== null}
                    aria-pressed={chosen}
                    onClick={() => pick(s.start)}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center border px-2 text-sm disabled:cursor-not-allowed disabled:opacity-40",
                      chosen ? "border-helios-yellow bg-helios-yellow text-asphalt" : "border-graphite bg-carbon hover:border-bone/60",
                    )}
                  >
                    <span className="font-hud font-semibold">{busy === s.start ? <Loader2 aria-label="Holding" className="size-4 animate-spin" /> : s.label}</span>
                    <span className={cn("text-[0.7rem]", chosen ? "text-asphalt" : "text-steel")}>{s.free === 0 ? "Full" : `${s.free} left`}</span>
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>
      )}

      {error && <FormAlert kind="error" title="That slot isn't available">{error}</FormAlert>}
      {value && <HoldNotice key={value.holdToken} value={value} onExpire={() => onChange(null)} />}
    </div>
  );
}

function HoldNotice({ value, onExpire }: { value: HeldSlot; onExpire: () => void }) {
  const [left, setLeft] = useState(() => new Date(value.expiresAt).getTime() - Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      const ms = new Date(value.expiresAt).getTime() - Date.now();
      setLeft(ms);
      if (ms <= 0) {
        clearInterval(t);
        onExpire();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [value.expiresAt, onExpire]);
  const m = Math.max(0, Math.floor(left / 60_000));
  const s = Math.max(0, Math.floor((left % 60_000) / 1000));
  return (
    <div className="border-l-4 border-helios-yellow bg-carbon p-4 text-sm" role="status">
      <p className="font-semibold">{slotLabel(value.start)}</p>
      <p className="text-steel">
        We&rsquo;re holding this slot for you for{" "}
        <span className="font-hud text-bone" aria-hidden="true">
          {m}:{String(s).padStart(2, "0")}
        </span>
        <span className="sr-only">{m} minutes</span>. Finish booking before then.
      </p>
    </div>
  );
}

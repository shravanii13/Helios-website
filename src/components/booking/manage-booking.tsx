"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FormAlert } from "@/components/forms/field";
import { SlotPicker, type HeldSlot, type SlotQueryInput } from "./slot-picker";
import { cancelBooking, rescheduleBooking } from "@/app/(site)/booking/[token]/actions";

/** Reschedule / cancel controls on the signed manage-booking page. */
export function ManageBooking({ token, query }: { token: string; query: SlotQueryInput }) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "reschedule">("idle");
  const [slot, setSlot] = useState<HeldSlot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: true; url: string } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.ok) router.replace(r.url);
      else setError(r.error);
    });

  return (
    <div className="space-y-6">
      {mode === "idle" ? (
        <div className="flex flex-wrap gap-4">
          <Button type="button" onClick={() => setMode("reschedule")}>
            Reschedule
          </Button>
          <Dialog>
            <DialogTrigger asChild>
              <Button type="button" variant="outline">
                Cancel booking
              </Button>
            </DialogTrigger>
            <DialogContent className="border-graphite bg-carbon">
              <DialogHeader>
                <DialogTitle className="font-display text-2xl font-extrabold italic uppercase">Cancel this booking?</DialogTitle>
                <DialogDescription>Your slot will be released for someone else. You can book again any time.</DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-3">
                <Button type="button" variant="destructive" disabled={pending} onClick={() => run(() => cancelBooking(token))}>
                  {pending ? "Cancelling…" : "Yes, cancel"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      ) : (
        <div className="space-y-6 border border-graphite bg-carbon p-5">
          <h2 className="text-2xl">Choose a new time</h2>
          <SlotPicker query={{ ...query, booking: token }} value={slot} onChange={setSlot} />
          <div className="flex flex-wrap gap-4">
            <Button type="button" disabled={!slot || pending} onClick={() => slot && run(() => rescheduleBooking(token, { start: slot.start, holdToken: slot.holdToken }))}>
              {pending ? "Moving…" : "Move my booking"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMode("idle")}>
              Keep the current time
            </Button>
          </div>
        </div>
      )}
      {error && <FormAlert kind="error" title="That didn't work">{error}</FormAlert>}
    </div>
  );
}

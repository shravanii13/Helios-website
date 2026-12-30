"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/field";
import { SlotPicker, type HeldSlot } from "@/components/booking/slot-picker";
import { bookWarrantyService } from "@/app/(site)/warranty/actions";
import { releaseHoldAction } from "@/app/(site)/booking-actions";

/** After approval: pick a warranty service slot (same engine as /service, marked as warranty work). */
export function ClaimSlot({ token, locations }: { token: string; locations: { id: string; name: string }[] }) {
  const router = useRouter();
  const [location, setLocation] = useState(locations[0]?.id ?? "");
  const [slot, setSlot] = useState<HeldSlot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-6">
      {locations.length > 1 && (
        <label className="block space-y-2 text-sm">
          <span className="font-medium">Workshop</span>
          <select value={location} onChange={(e) => { if (slot) void releaseHoldAction(slot.holdToken); setLocation(e.target.value); setSlot(null); }} className="h-11 w-full rounded-sm border border-input bg-black/25 px-3">
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {location && <SlotPicker query={{ kind: "WARRANTY", location }} value={slot} onChange={setSlot} />}
      {error && <FormAlert kind="error" title="That didn't work">{error}</FormAlert>}
      <Button
        type="button"
        size="lg"
        disabled={!slot || pending}
        onClick={() =>
          slot &&
          start(async () => {
            setError(null);
            const r = await bookWarrantyService(token, { location, start: slot.start, holdToken: slot.holdToken });
            if (r.ok) router.push(r.url);
            else setError(r.error);
          })
        }
      >
        {pending ? "Booking…" : "Book warranty service"}
      </Button>
    </div>
  );
}

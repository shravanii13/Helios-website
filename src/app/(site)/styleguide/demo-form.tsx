"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ConsentCheckbox, Field, FormAlert } from "@/components/forms/field";

/** Interactive pieces of the styleguide. Not a real form: nothing is submitted. */
export function DemoForm() {
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "error" | "success">("idle");

  return (
    <form
      noValidate
      className="grid gap-6 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        setState(consent ? "success" : "error");
      }}
    >
      <Field label="Full name" required hint="As it should appear on the booking.">
        {(p) => <Input {...p} autoComplete="name" placeholder="e.g. Asha Rao" />}
      </Field>
      <Field label="Phone" required error="Enter a 10-digit Indian mobile number.">
        {(p) => <Input {...p} type="tel" inputMode="tel" autoComplete="tel" defaultValue="98765" />}
      </Field>
      <Field label="Preferred variant">
        {(p) => (
          <Select>
            <SelectTrigger {...p} className="w-full">
              <SelectValue placeholder="Choose a variant" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="a">Mining</SelectItem>
              <SelectItem value="b">Defence</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Riding experience</legend>
        <RadioGroup defaultValue="some" className="flex flex-wrap gap-5">
          {[
            ["none", "None"],
            ["some", "Some"],
            ["lots", "Lots"],
          ].map(([v, l]) => (
            <div key={v} className="flex items-center gap-2">
              <RadioGroupItem value={v} id={`exp-${v}`} />
              <Label htmlFor={`exp-${v}`}>{l}</Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      <Field label="Notes" className="md:col-span-2">
        {(p) => <Textarea {...p} placeholder="Anything we should know?" />}
      </Field>
      <div className="md:col-span-2">
        <ConsentCheckbox
          checked={consent}
          onCheckedChange={setConsent}
          purpose="arrange this test ride"
          error={state === "error" && !consent ? "Please agree before continuing." : undefined}
        />
      </div>
      <div className="flex flex-wrap items-center gap-4 md:col-span-2">
        <Button type="submit">Submit (demo)</Button>
        <Dialog>
          <DialogTrigger asChild>
            <Button type="button" variant="outline">
              Open dialog
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm booking</DialogTitle>
              <DialogDescription>Dialogs trap focus, close on Escape and return focus to the trigger.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button>Confirm</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <div className="md:col-span-2" aria-live="polite">
        {state === "success" && <FormAlert kind="success" title="Booked (demo)">A confirmation email would go out now.</FormAlert>}
        {state === "error" && <FormAlert kind="error" title="We couldn't submit that">Check the highlighted fields and try again.</FormAlert>}
      </div>
    </form>
  );
}

import type { Metadata } from "next";
import { A, ActionForm, Area, Check, Choice, Flash, PageTitle, Panel, Table, Text, one, words, type SearchParams } from "@/components/admin/ui";
import { KeepForm } from "@/components/admin/keep-form";
import { requireStaff } from "@/lib/auth/session";
import { addDaysISO, formatIST, istDateKey, istInstant } from "@/lib/booking/time";
import { db } from "@/lib/db";
import { addBlackout, removeBlackout, saveLocation } from "./actions";

export const instant = false;
export const metadata: Metadata = { title: "Calendar" };

const DAYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] as const;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const sp = await searchParams;
  const locations = await db.location.findMany({ include: { resources: { orderBy: { kind: "asc" } }, blackouts: { orderBy: { startsOn: "asc" } } }, orderBy: { name: "asc" } });
  const loc = locations.find((l) => l.id === one(sp.location)) ?? locations[0];
  if (!loc) return <p>No locations yet. Run the seed.</p>;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.from)) ? one(sp.from) : istDateKey(new Date());
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(from, i));
  const bookings = await db.booking.findMany({
    where: { locationId: loc.id, status: { not: "CANCELLED" }, startsAt: { gte: istInstant(from, "00:00"), lt: istInstant(addDaysISO(from, 7), "00:00") } },
    include: { resource: true },
    orderBy: { startsAt: "asc" },
  });
  const link = (d: string) => `/admin/calendar?location=${loc.id}&from=${d}`;
  const back = link(from);
  const hours = loc.hours as Record<string, [string, string][]>;
  const key = (d: Date) => d.toISOString().slice(0, 10);

  return (
    <>
      <PageTitle>Calendar</PageTitle>
      <Flash searchParams={searchParams} />
      <ul className="mb-4 flex flex-wrap gap-4">
        {locations.map((l) => (
          <li key={l.id}>{l.id === loc.id ? <strong aria-current="true">{l.name}</strong> : <A href={`/admin/calendar?location=${l.id}&from=${from}`}>{l.name}</A>}</li>
        ))}
      </ul>
      <div className="mb-4 flex gap-4">
        <A href={link(addDaysISO(from, -7))}>Previous 7 days</A>
        <A href={link(addDaysISO(from, 7))}>Next 7 days</A>
      </div>
      {days.map((day) => {
        const mine = bookings.filter((b) => istDateKey(b.startsAt) === day);
        const closed = loc.blackouts.filter((b) => key(b.startsOn) <= day && day <= key(b.endsOn));
        return (
          <Panel key={day} title={formatIST(istInstant(day, "12:00"), "EEE d MMM")}>
            {closed.map((c) => (
              <p key={c.id} className="text-sm text-gt-red-bright">
                Closed{c.resourceKind ? ` (${words(c.resourceKind)})` : ""}: {c.reason}
              </p>
            ))}
            <Table
              caption={`Bookings on ${day}`}
              head={["Time", "Booking", "Resource (seat)", "Customer", "Status"]}
              empty="No bookings."
              rows={mine.map((b) => ({ key: b.id, cells: [`${formatIST(b.startsAt, "HH:mm")}–${formatIST(b.endsAt, "HH:mm")}`, <A key="r" href={`/admin/jobs/${b.id}`}>{b.ref}</A>, `${b.resource.name} (${b.seat + 1})`, b.name, words(b.status)] }))}
            />
          </Panel>
        );
      })}

      <Panel title="Closed dates">
        <Table
          caption="Closed dates"
          head={["From", "To", "Applies to", "Reason", ""]}
          empty="No closed dates."
          rows={loc.blackouts.map((b) => ({
            key: b.id,
            cells: [key(b.startsOn), key(b.endsOn), b.resourceKind ? words(b.resourceKind) : "Whole location", b.reason, <ActionForm key="x" action={removeBlackout} back={back} hidden={{ id: b.id }} submit="Remove" variant="secondary" label={`Remove closed date ${b.reason}`} />],
          }))}
        />
        <ActionForm action={addBlackout} back={back} hidden={{ locationId: loc.id }} submit="Add closed dates" label="Add closed dates" className="grid gap-3 sm:grid-cols-2">
          <Text label="From" type="date" name="startsOn" required />
          <Text label="To (same day if empty)" type="date" name="endsOn" />
          <Choice label="Applies to" name="resourceKind" options={[["", "Whole location"], ["TEST_RIDE", "Test rides"], ["SERVICE_BAY", "Service bays"]]} />
          <Text label="Reason" name="reason" required maxLength={200} />
        </ActionForm>
      </Panel>

      <Panel title="Hours, slots and capacity">
        <KeepForm key={loc.id} action={saveLocation} back={back} hidden={{ id: loc.id }} submit="Save location" label="Location settings" className="grid gap-3 sm:grid-cols-2">
          <Text label="Name" name="name" defaultValue={loc.name} required />
          <Text label="Map link" name="mapUrl" type="url" defaultValue={loc.mapUrl ?? ""} />
          <div className="sm:col-span-2">
            <Area label="Address" name="address" defaultValue={loc.address} rows={2} required />
          </div>
          {DAYS.map(([d, label]) => (
            <Text key={d} label={`${label} hours`} name={`hours_${d}`} defaultValue={(hours[d] ?? []).map((w) => w.join("-")).join(", ")} hint="e.g. 09:30-13:00, 14:00-17:30. Empty means closed." />
          ))}
          <Choice label="Slot length" name="slotMinutes" defaultValue={String(loc.slotMinutes)} options={["15", "20", "30", "45", "60"].map((v) => [v, `${v} minutes`] as const)} />
          <Text label="Test ride length (minutes)" name="testRideMinutes" type="number" min={5} max={240} defaultValue={loc.testRideMinutes} />
          <Text label="Minimum notice (hours)" name="minNoticeHours" type="number" min={0} defaultValue={loc.minNoticeHours} />
          <Text label="Bookable days ahead" name="maxAdvanceDays" type="number" min={1} max={365} defaultValue={loc.maxAdvanceDays} />
          {loc.resources.map((r) => (
            <Text key={r.id} label={`Capacity: ${r.name}`} name={`capacity_${r.kind}`} type="number" min={1} max={50} defaultValue={r.capacity} />
          ))}
          <Check label="Ride length is confirmed: show it on the site" name="rideMinutesConfirmed" defaultChecked={loc.rideMinutesConfirmed} />
        </KeepForm>
      </Panel>
    </>
  );
}

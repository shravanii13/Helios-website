/**
 * Email templates. Each returns { subject, html, text, attachments? } for sendEmail().
 * Wording sticks to facts we have: no promised response times, no invented policies.
 */
import { site } from "@data/site";
import { buildIcs } from "@/lib/ics";
import { formatIST } from "@/lib/booking/time";
import { formatINR } from "@/lib/money";
import { renderEmail, type EmailBlock } from "./layout";
import type { EmailAttachment } from "./transport";

export type BookingForEmail = {
  ref: string;
  kind: "TEST_RIDE" | "SERVICE" | "WARRANTY";
  status: string;
  startsAt: Date;
  endsAt: Date;
  name: string;
  manageVersion: number;
  location: { name: string; address: string };
  variantName?: string | null;
  serviceNames?: string[];
  estimate?: { durationMinutes: number; pricePaise: number | null } | null;
};

const KIND_LABEL = { TEST_RIDE: "Test ride", SERVICE: "Service appointment", WARRANTY: "Warranty service" } as const;
const when = (b: BookingForEmail) => `${formatIST(b.startsAt, "EEEE d MMMM yyyy")}, ${formatIST(b.startsAt, "h:mm a")} – ${formatIST(b.endsAt, "h:mm a")} IST`;

function ics(b: BookingForEmail, manageUrl: string, cancelled = false): EmailAttachment {
  return {
    filename: `${b.ref}.ics`,
    contentType: "text/calendar; charset=utf-8",
    content: Buffer.from(
      buildIcs({
        uid: `${b.ref}@thr-sales`,
        sequence: b.manageVersion,
        start: b.startsAt,
        end: b.endsAt,
        summary: `${KIND_LABEL[b.kind]} · Team Helios Racing (${b.ref})`,
        location: `${b.location.name}, ${b.location.address}`,
        description: `Booking ${b.ref}. Manage or cancel: ${manageUrl}`,
        url: manageUrl,
        status: cancelled ? "CANCELLED" : "CONFIRMED",
        organizerEmail: site.email,
      }),
    ),
  };
}

function bookingRows(b: BookingForEmail): [string, string][] {
  return [
    ["Booking", b.ref],
    ["What", KIND_LABEL[b.kind] + (b.variantName ? ` · ${b.variantName}` : "")],
    ...(b.serviceNames?.length ? ([["Services", b.serviceNames.join(", ")]] as [string, string][]) : []),
    ["When", when(b)],
    ["Where", `${b.location.name}, ${b.location.address}`],
    ...(b.estimate
      ? ([
          ["Estimated time", `${Math.round((b.estimate.durationMinutes / 60) * 10) / 10} h`],
          ["Estimated price", b.estimate.pricePaise === null ? "On inspection" : formatINR(b.estimate.pricePaise)],
        ] as [string, string][])
      : []),
  ];
}

const TEST_RIDE_EXPECT = [
  "Bring your driving licence: we check it on arrival.",
  "You'll get a safety briefing and sign a waiver on site.",
  "Helmet and safety gear are provided.",
  "Rides take place on a supervised track.",
];

export function bookingConfirmed(b: BookingForEmail, manageUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${b.name}, you're booked. Here are the details; a calendar invite is attached.` },
    { kind: "rows", rows: bookingRows(b) },
    ...(b.kind === "TEST_RIDE" ? ([{ kind: "p", text: "What to expect:" }, { kind: "list", items: TEST_RIDE_EXPECT }] as EmailBlock[]) : []),
    ...(b.kind !== "TEST_RIDE" ? ([{ kind: "note", text: "Estimates are indicative. Work priced on inspection is quoted before we start." }] as EmailBlock[]) : []),
    { kind: "cta", label: "View, reschedule or cancel", url: manageUrl },
    { kind: "p", text: "This link is personal to your booking. Don't share it." },
  ];
  return { subject: `Booked: ${KIND_LABEL[b.kind]}, ${formatIST(b.startsAt, "d MMM, h:mm a")} (${b.ref})`, ...renderEmail({ preheader: when(b), heading: "You're booked", blocks }), attachments: [ics(b, manageUrl)] };
}

export function bookingRescheduled(b: BookingForEmail, manageUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${b.name}, your booking has moved to the time below. The updated calendar invite is attached; earlier links no longer work.` },
    { kind: "rows", rows: bookingRows(b) },
    { kind: "cta", label: "View your booking", url: manageUrl },
  ];
  return { subject: `Rescheduled: ${formatIST(b.startsAt, "d MMM, h:mm a")} (${b.ref})`, ...renderEmail({ preheader: when(b), heading: "Booking moved", blocks }), attachments: [ics(b, manageUrl)] };
}

export function bookingCancelled(b: BookingForEmail, manageUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${b.name}, your booking ${b.ref} for ${when(b)} has been cancelled.` },
    { kind: "p", text: "You can book again any time on the website." },
  ];
  return { subject: `Cancelled: ${KIND_LABEL[b.kind]} (${b.ref})`, ...renderEmail({ preheader: `Booking ${b.ref} cancelled`, heading: "Booking cancelled", blocks }), attachments: [ics(b, manageUrl, true)] };
}

export function bookingReminder(b: BookingForEmail, manageUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${b.name}, a reminder that your booking is coming up.` },
    { kind: "rows", rows: bookingRows(b) },
    ...(b.kind === "TEST_RIDE" ? ([{ kind: "list", items: TEST_RIDE_EXPECT }] as EmailBlock[]) : []),
    { kind: "cta", label: "Need to change it?", url: manageUrl },
  ];
  return { subject: `Reminder: ${KIND_LABEL[b.kind]} ${formatIST(b.startsAt, "EEE d MMM, h:mm a")}`, ...renderEmail({ preheader: when(b), heading: "See you soon", blocks }) };
}

const STATUS_TEXT: Record<string, string> = {
  CHECKED_IN: "Your vehicle has been checked in at the workshop.",
  IN_SERVICE: "Work on your vehicle has started.",
  READY: "Your vehicle is ready to collect.",
  COMPLETED: "Your service is complete. Thanks for riding with us.",
  NO_SHOW: "We missed you at your appointment. Book again any time.",
};

export function bookingStatusChanged(b: BookingForEmail, manageUrl: string) {
  const label = b.status.replace(/_/g, " ").toLowerCase();
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${b.name}, ${STATUS_TEXT[b.status] ?? `your booking is now: ${label}.`}` },
    { kind: "rows", rows: [["Booking", b.ref], ["Status", label[0].toUpperCase() + label.slice(1)], ["Where", `${b.location.name}, ${b.location.address}`]] },
    { kind: "cta", label: "View your booking", url: manageUrl },
  ];
  return { subject: `${b.ref}: ${label}`, ...renderEmail({ preheader: STATUS_TEXT[b.status] ?? label, heading: "Booking update", blocks }) };
}

export function warrantyRegistered(v: { name: string; vin: string; variantName: string; purchaseDate: Date }, statusUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${v.name}, your Helios is registered for warranty.` },
    { kind: "rows", rows: [["VIN", v.vin], ["Variant", v.variantName], ["Purchase date", formatIST(v.purchaseDate, "d MMMM yyyy")]] },
    { kind: "p", text: "Check your cover any time with your VIN and the phone number you registered." },
    { kind: "cta", label: "Check warranty status", url: statusUrl },
  ];
  return { subject: `Warranty registered: ${v.vin}`, ...renderEmail({ preheader: `VIN ${v.vin}`, heading: "Warranty registered", blocks }) };
}

const CLAIM_TEXT: Record<string, string> = {
  SUBMITTED: "We've received your warranty claim.",
  UNDER_REVIEW: "Your claim is being reviewed by the team.",
  APPROVED: "Good news: your claim has been approved. Pick a warranty service slot using the button below.",
  REJECTED: "Your claim wasn't approved.",
  SERVICE_SCHEDULED: "Your warranty service is booked.",
  RESOLVED: "Your claim is resolved.",
};

export function claimUpdate(c: { ref: string; name: string; status: string; component: string; rejectReason?: string | null }, claimUrl: string) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${c.name}, ${CLAIM_TEXT[c.status] ?? "your claim has been updated."}` },
    { kind: "rows", rows: [["Claim", c.ref], ["Component", c.component], ["Status", c.status.replace(/_/g, " ").toLowerCase()]] },
    ...(c.status === "REJECTED" && c.rejectReason ? ([{ kind: "note", text: `Reason: ${c.rejectReason}` }] as EmailBlock[]) : []),
    { kind: "cta", label: c.status === "APPROVED" ? "Choose a service slot" : "View your claim", url: claimUrl },
    { kind: "p", text: "This link is personal to your claim. Don't share it." },
  ];
  return { subject: `Warranty claim ${c.ref}: ${c.status.replace(/_/g, " ").toLowerCase()}`, ...renderEmail({ preheader: CLAIM_TEXT[c.status] ?? "Claim update", heading: "Warranty claim", blocks }) };
}

export function leadAcknowledged(l: { name: string; kind: "SALES" | "FINANCE"; summary: string }) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: `Hi ${l.name}, thanks for getting in touch. We've got your ${l.kind === "SALES" ? "sales" : "finance"} enquiry and the team will reply using the details you gave.` },
    { kind: "rows", rows: [["Your enquiry", l.summary]] },
  ];
  return { subject: `We've got your ${l.kind === "SALES" ? "sales" : "finance"} enquiry`, ...renderEmail({ preheader: l.summary, heading: "Thanks for your enquiry", blocks }) };
}

/** Short notice to the team inbox about something new to act on. */
export function staffNotice(title: string, rows: [string, string][], link?: { label: string; url: string }) {
  const blocks: EmailBlock[] = [{ kind: "rows", rows }, ...(link ? ([{ kind: "cta", ...link }] as EmailBlock[]) : [])];
  return { subject: `[THR] ${title}`, ...renderEmail({ preheader: title, heading: title, blocks }) };
}

/** Passwordless sign-in. The link works once and expires quickly. */
export function signInLink(url: string, staff: boolean) {
  const blocks: EmailBlock[] = [
    { kind: "p", text: staff ? "Use this link to sign in to the THR admin panel." : "Use this link to sign in to your account." },
    { kind: "cta", label: "Sign in", url },
    { kind: "note", text: "The link works once and expires in 15 minutes. If you didn't ask for it, ignore this email." },
  ];
  return { subject: staff ? "Your THR staff sign-in link" : "Your sign-in link", ...renderEmail({ preheader: "Your sign-in link", heading: "Sign in", blocks }) };
}

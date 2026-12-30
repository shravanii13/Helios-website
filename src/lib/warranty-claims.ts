import "server-only";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { claimUpdate, staffNotice } from "@/lib/email/templates";
import { signLink, siteUrl, verifyLink } from "@/lib/links";
import { COMPONENT_LABEL } from "@/lib/warranty";

/** Claim timeline: Submitted → Under review → Approved / Rejected → Service scheduled → Resolved. */
export type ClaimStatus = "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "SERVICE_SCHEDULED" | "RESOLVED";

export function claimUrl(c: { id: string; accessVersion: number }) {
  return siteUrl(`/warranty/claim/${signLink(c.id, "claim", c.accessVersion, new Date(Date.now() + 120 * 86_400_000))}`);
}

export async function claimFromToken(token: string) {
  const p = verifyLink(decodeURIComponent(token), "claim");
  if (!p) return null;
  const c = await db.warrantyClaim.findUnique({
    where: { id: p.i },
    include: {
      vehicle: { include: { variant: { select: { name: true } } } },
      events: { orderBy: { createdAt: "asc" } },
      booking: { select: { id: true, ref: true, startsAt: true, endsAt: true, manageVersion: true, status: true, locationId: true } },
      uploads: { select: { id: true, mime: true, originalName: true } },
    },
  });
  return c && c.accessVersion === p.v ? c : null;
}

export async function emailClaim(claimId: string) {
  const c = await db.warrantyClaim.findUnique({ where: { id: claimId }, include: { vehicle: true } });
  if (!c) return;
  const t = claimUpdate({ ref: c.ref, name: c.vehicle.ownerName, status: c.status, component: COMPONENT_LABEL[c.component] ?? c.component, rejectReason: c.rejectReason }, claimUrl(c));
  await sendEmail({ template: `claim.${c.status.toLowerCase()}`, to: c.vehicle.email, related: { type: "WarrantyClaim", id: c.id }, ...t });
  if (c.status === "SUBMITTED") {
    await sendEmail({
      template: "staff.claim.submitted",
      to: site.email,
      related: { type: "WarrantyClaim", id: c.id },
      ...staffNotice(`New warranty claim ${c.ref}`, [["VIN", c.vehicle.vin], ["Component", COMPONENT_LABEL[c.component] ?? c.component], ["Owner", c.vehicle.ownerName]]),
    });
  }
}

/**
 * Staff decision on a claim (admin UI in Phase 7). Rejections need a reason,
 * which the customer sees. Every change is a timeline event and an email.
 */
export async function reviewClaim(claimId: string, status: Extract<ClaimStatus, "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "RESOLVED">, actorId: string | null, reason?: string) {
  if (status === "REJECTED" && !reason?.trim()) throw new Error("A rejection needs a reason the customer can read.");
  const c = await db.warrantyClaim.update({
    where: { id: claimId },
    data: { status, rejectReason: status === "REJECTED" ? reason!.trim() : null, events: { create: { status, note: reason?.trim() || null, actorId } } },
  });
  await emailClaim(c.id);
  return c;
}

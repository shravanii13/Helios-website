"use server";

import { ActionError, runStaff, str } from "@/lib/admin/action";
import { nextClaimSteps } from "@/lib/admin/flows";
import { db } from "@/lib/db";
import { reviewClaim } from "@/lib/warranty-claims";

export async function decideClaim(fd: FormData) {
  await runStaff(fd, "/admin/claims", async (user) => {
    const c = await db.warrantyClaim.findUnique({ where: { id: str(fd, "id") } });
    if (!c) throw new ActionError("That claim doesn't exist.");
    const to = nextClaimSteps(c.status).find((s) => s === str(fd, "to"));
    if (!to) throw new ActionError("That decision is no longer available. Reload the page.");
    const reason = str(fd, "reason").slice(0, 1000);
    if (to === "REJECTED" && reason.length < 5) throw new ActionError("A rejection needs a reason the customer can read.");
    await reviewClaim(c.id, to, user.id, reason || undefined);
    return { action: `claim.${to.toLowerCase()}`, entity: "WarrantyClaim", entityId: c.id, diff: { from: c.status, to, reason: reason || null }, message: `${c.ref}: ${to.replace("_", " ").toLowerCase()}. Customer emailed.` };
  });
}

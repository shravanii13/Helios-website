"use server";

import { z } from "zod";
import { ActionError, runStaff, str } from "@/lib/admin/action";
import { db } from "@/lib/db";

export async function setLeadStatus(fd: FormData) {
  await runStaff(fd, "/admin/leads", async () => {
    const id = str(fd, "id");
    const status = z.enum(["NEW", "CONTACTED", "CLOSED"]).parse(str(fd, "status"));
    const res = await db.lead.updateMany({ where: { id }, data: { status } });
    if (!res.count) throw new ActionError("That lead doesn't exist.");
    return { action: "lead.status", entity: "Lead", entityId: id, diff: { status }, message: "Lead updated." };
  });
}

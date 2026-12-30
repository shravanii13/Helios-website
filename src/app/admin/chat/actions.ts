"use server";

import { ActionError, runStaff, str } from "@/lib/admin/action";
import { db } from "@/lib/db";

export async function closeHandoff(fd: FormData) {
  await runStaff(fd, "/admin/chat", async () => {
    const id = str(fd, "id");
    const res = await db.handoffTicket.updateMany({ where: { id, status: "OPEN" }, data: { status: "CLOSED", closedAt: new Date() } });
    if (!res.count) throw new ActionError("That handoff is already closed.");
    return { action: "handoff.close", entity: "HandoffTicket", entityId: id, message: "Handoff closed." };
  });
}

export async function resolveQuestion(fd: FormData) {
  await runStaff(fd, "/admin/chat", async () => {
    const id = str(fd, "id");
    const res = await db.unansweredQuestion.updateMany({ where: { id, resolved: false }, data: { resolved: true } });
    if (!res.count) throw new ActionError("Already marked as dealt with.");
    return { action: "question.resolve", entity: "UnansweredQuestion", entityId: id, message: "Marked as dealt with." };
  });
}

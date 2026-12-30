"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { site } from "@data/site";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { staffNotice } from "@/lib/email/templates";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { redact } from "@/lib/chat/redact";
import { consentField, emailField, fieldErrors, honeypotField, nameField, phoneField } from "@/lib/validation";

export type HandoffState = { status: "idle" } | { status: "ok"; ref: string } | { status: "error"; message: string; errors?: Record<string, string> };

const schema = z
  .object({
    name: nameField,
    email: emailField.or(z.literal("")),
    phone: phoneField.or(z.literal("")),
    summary: z.string().trim().min(5, "Tell us briefly what you need.").max(1000),
    consent: consentField,
    website: honeypotField,
  })
  .refine((d) => d.email || d.phone, { path: ["email"], message: "Give an email address or a mobile number." });

/** A customer asks for a person (PROMPT.md §4.10): a ticket for the team, plus an email to them. */
export async function submitHandoff(_prev: HandoffState, formData: FormData): Promise<HandoffState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    if (errors.website) return { status: "error", message: "Something went wrong. Please try again." };
    return { status: "error", message: "Please check the highlighted fields.", errors };
  }
  const d = parsed.data;
  if (!(await rateLimit(`handoff:${await clientIpHash()}`, { limit: 3, windowSeconds: 600 })).ok) {
    return { status: "error", message: `Too many requests. Please email ${site.email}.` };
  }
  const cookieId = (await cookies()).get("thr_chat")?.value;
  const session = cookieId ? await db.chatSession.findUnique({ where: { id: cookieId }, select: { id: true } }) : null;
  const summary = redact(d.summary);
  const t = await db.handoffTicket.create({ data: { sessionId: session?.id, name: d.name, email: d.email || null, phone: d.phone || null, summary } });
  const ref = t.id.slice(-6).toUpperCase();
  await sendEmail({
    template: "staff.handoff",
    to: site.email,
    related: { type: "HandoffTicket", id: t.id },
    ...staffNotice(`Chat handoff ${ref}`, [["Name", d.name], ["Email", d.email || "not given"], ["Mobile", d.phone || "not given"], ["Needs", summary]]),
  });
  return { status: "ok", ref };
}

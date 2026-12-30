import "server-only";
import { db } from "@/lib/db";
import { DEMO_MODE } from "@/lib/flags";
import { configuredTransport, type EmailAttachment, type EmailTransport } from "./transport";

export type SendEmailInput = {
  template: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
  related?: { type: string; id: string };
  /** Carries a sign-in link: hidden in the admin outbox, and not kept once really delivered. */
  sensitive?: boolean;
};

/**
 * Send (or just record) an email.
 * - Always written to EmailLog: the outbox, visible in /admin/outbox (Phase 7).
 * - Demo mode: the recipient is replaced by DEMO_INBOX; the original stays in the log.
 * - Delivered through Resend only when RESEND_API_KEY is set.
 * Never throws: a booking must not fail because an email did. Failures are logged.
 */
export async function sendEmail(input: SendEmailInput, transport: EmailTransport | null = configuredTransport()): Promise<string | null> {
  const to = DEMO_MODE ? process.env.DEMO_INBOX || "delivered@resend.dev" : input.to;
  try {
    const log = await db.emailLog.create({
      data: {
        template: input.template,
        to,
        originalTo: input.to,
        subject: DEMO_MODE ? `[DEMO] ${input.subject}` : input.subject,
        html: input.html,
        attachments: (input.attachments ?? []).map((a) => ({ filename: a.filename, contentType: a.contentType, size: a.content.length })),
        status: "LOGGED",
        relatedType: input.related?.type,
        relatedId: input.related?.id,
      },
      select: { id: true, subject: true },
    });
    if (transport) {
      try {
        const { id } = await transport.send({ to, subject: log.subject, html: input.html, text: input.text, attachments: input.attachments });
        const scrub = input.sensitive && !DEMO_MODE ? { html: "(sign-in link removed after delivery)" } : {};
        await db.emailLog.update({ where: { id: log.id }, data: { status: "SENT", providerId: id, ...scrub } });
      } catch (e) {
        await db.emailLog.update({ where: { id: log.id }, data: { status: "FAILED", error: String((e as Error).message).slice(0, 500) } });
      }
    }
    return log.id;
  } catch (e) {
    console.error("sendEmail: could not write the outbox", e);
    return null;
  }
}

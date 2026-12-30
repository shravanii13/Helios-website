/**
 * Email transports. The outbox (EmailLog table) always records every message;
 * a transport actually delivers it. Resend switches on when RESEND_API_KEY is
 * set. Without it, mail only goes to the outbox (DECISIONS.md #9).
 */
export type EmailAttachment = { filename: string; contentType: string; content: Buffer };
export type OutgoingEmail = { to: string; subject: string; html: string; text: string; attachments?: EmailAttachment[]; replyTo?: string };

export interface EmailTransport {
  readonly name: string;
  send(msg: OutgoingEmail): Promise<{ id: string }>;
}

/** Resend over its REST API (no SDK needed). */
export function resendTransport(apiKey: string, from: string): EmailTransport {
  return {
    name: "resend",
    async send(msg) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
          reply_to: msg.replyTo,
          attachments: msg.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64"), content_type: a.contentType })),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok || !body.id) throw new Error(`Resend ${res.status}: ${body.message ?? "unknown error"}`);
      return { id: body.id };
    },
  };
}

export function configuredTransport(): EmailTransport | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return resendTransport(key, process.env.EMAIL_FROM || "Team Helios Racing <onboarding@resend.dev>");
}

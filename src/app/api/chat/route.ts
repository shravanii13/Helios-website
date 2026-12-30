import { cookies } from "next/headers";
import { connection } from "next/server";
import { createUIMessageStream, createUIMessageStreamResponse, type ModelMessage } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { askModel } from "@/lib/chat/ai-answer";
import { reserveBudget } from "@/lib/chat/budget";
import { HISTORY_MESSAGES, LIMITS, MAX_INPUT_CHARS, RETENTION_DAYS, type ReplyMeta } from "@/lib/chat/config";
import { answerFaq } from "@/lib/chat/faq-mode";
import { matchIntent } from "@/lib/chat/faq-intent";
import { chatModel, type ChatModel, type FailReason } from "@/lib/chat/model";
import { SAVED_QUESTIONS, type SavedAnswers } from "@/lib/chat/offline";
import { purgeOldChats } from "@/lib/chat/purge";
import { systemPrompt } from "@/lib/chat/prompt";
import { redact } from "@/lib/chat/redact";
import { buildTools, type ToolContext, type ToolResult } from "@/lib/chat/tools";

export const maxDuration = 30;

const COOKIE = "thr_chat";
const body = z.object({ message: z.string().trim().min(1).max(MAX_INPUT_CHARS), fresh: z.boolean().optional() });
const fail = (status: number, message: string) => new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Which assistant is running, so the panel can describe itself truthfully. */
export async function GET(req: Request) {
  await connection(); // read the key at request time, not at build time
  const chat = chatModel(req.headers);
  const saved = await savedAnswers().catch(() => ({}));
  return Response.json({ ...(chat ? { mode: "ai", provider: chat.label } : { mode: "faq" }), saved }, { headers: { "cache-control": "no-store" } });
}

/** The general answers, for the panel to keep in case it can't reach this server later. */
async function savedAnswers(): Promise<SavedAnswers> {
  const saved: SavedAnswers = {};
  // One at a time: these are quick, and local databases dislike parallel queries.
  for (const q of SAVED_QUESTIONS) saved[matchIntent(q).topic] = await answerFaq(q, { ipHash: "", question: q, sessionId: "" });
  return saved;
}

/**
 * One chat turn. The client sends only the new message: history is read from the
 * database, so a caller can't forge earlier replies or tool results.
 */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, `Please send a message of up to ${MAX_INPUT_CHARS} characters.`);
  const ipHash = await clientIpHash();
  if (!(await rateLimit(`chat-ip:${ipHash}`, LIMITS.perIp)).ok) return fail(429, "You're sending messages very quickly. Please wait a few minutes.");
  const chat = chatModel(req.headers);

  const jar = await cookies();
  const cookieId = parsed.data.fresh ? undefined : jar.get(COOKIE)?.value;
  let session = cookieId ? await db.chatSession.findFirst({ where: { id: cookieId, expiresAt: { gt: new Date() } }, select: { id: true } }) : null;
  if (!session) {
    await purgeOldChats();
    session = await db.chatSession.create({ data: { ipHash, expiresAt: new Date(Date.now() + RETENTION_DAYS * 24 * 3600 * 1000) }, select: { id: true } });
    jar.set(COOKIE, session.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 24 * 3600 });
  }
  const sessionId = session.id;
  if (!(await rateLimit(`chat-s:${sessionId}`, LIMITS.perSession)).ok) return fail(429, "This chat has reached its limit for now. Please try again later.");

  const question = redact(parsed.data.message);

  const ctx = { ipHash, question, sessionId };
  const removed = question === parsed.data.message ? "" : "Please don't share card, Aadhaar or PAN numbers; I removed it.\n\n";
  const past = chat ? await db.chatMessage.findMany({ where: { sessionId }, orderBy: { createdAt: "desc" }, take: HISTORY_MESSAGES, select: { role: true, content: true } }) : [];
  await db.chatMessage.create({ data: { sessionId, role: "user", content: { text: question } } });

  let reason: FailReason | undefined;
  if (chat) {
    // Whatever goes wrong in here, the visitor still gets the FAQ answer below.
    const r = await aiReply(chat, past, ctx).catch((e: unknown) => {
      console.error(`Chat: the AI reply failed (${e instanceof Error ? e.name : "unknown error"}). Answering from FAQ mode.`);
      return { ok: false as const, reason: "model" as const };
    });
    if (r.ok) {
      const text = removed + r.text;
      await db.chatMessage.create({ data: { sessionId, role: "assistant", content: { text: redact(text), tools: r.tools }, tokensIn: r.tokensIn, tokensOut: r.tokensOut } });
      return reply(text, r.results, { mode: "ai" });
    }
    reason = r.reason;
  }

  // No AI, or it couldn't answer: the site's own data still can.
  const faq = await answerFaq(question, ctx);
  const text = removed + faq.text;
  await db.chatMessage.create({ data: { sessionId, role: "assistant", content: { text: redact(text), tools: faq.cards.map((c) => c.type) } } });
  return reply(text, faq.cards.map((card) => ({ summary: "", card })), { mode: "faq", reason });
}

async function aiReply(chat: ChatModel, past: { role: string; content: unknown }[], ctx: ToolContext) {
  const history: ModelMessage[] = [...past].reverse().flatMap((m) => {
    const text = (m.content as { text?: string }).text;
    return text && (m.role === "user" || m.role === "assistant") ? [{ role: m.role, content: text }] : [];
  });
  const system = await systemPrompt();
  const allowed = (await rateLimit(`chat-ai:${ctx.ipHash}`, LIMITS.aiPerIp)).ok && (await rateLimit(`chat-ai-day:${ctx.ipHash}`, LIMITS.aiPerIpDay)).ok;
  const budget = allowed ? await reserveBudget(system.length + JSON.stringify(history).length + ctx.question.length, chat.modelId) : null;
  if (!budget) return { ok: false as const, reason: "limit" as const };
  const r = await askModel({ chat, system, messages: [...history, { role: "user", content: ctx.question }], tools: buildTools(ctx) });
  await budget.settle(r.tokensIn, r.tokensOut);
  return r;
}

/** The same stream shape for both modes, so the panel renders text and cards alike. */
function reply(text: string, results: ToolResult[], messageMetadata: ReplyMeta) {
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        const id = crypto.randomUUID();
        writer.write({ type: "start", messageMetadata });
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: text });
        writer.write({ type: "text-end", id });
        const shown = new Set<string>();
        for (const { summary, card } of results) {
          const output = { summary, card };
          if (shown.size === shown.add(JSON.stringify(output)).size) continue; // the same lookup twice
          const toolCallId = crypto.randomUUID();
          writer.write({ type: "tool-input-available", toolCallId, toolName: "card", input: {} });
          writer.write({ type: "tool-output-available", toolCallId, output });
        }
        writer.write({ type: "finish" });
      },
    }),
  });
}

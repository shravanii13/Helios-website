import type { ReplyMeta } from "./config";
import { FAQ_QUICK, matchIntent, type Topic } from "./faq-intent";
import type { ChatCard } from "./tools";

/**
 * What the panel says when the server can't be reached or fails. It wraps the
 * browser's fetch, so the visitor always gets a reply and never sees a raw error
 * such as "Failed to fetch". Runs in the browser; holds nothing private.
 */
export type SavedAnswers = Partial<Record<Topic, { text: string; cards: ChatCard[] }>>;

/** The quick questions whose answers are the same for everyone. Asking for a person needs the server. */
export const SAVED_QUESTIONS = FAQ_QUICK.filter((q) => matchIntent(q).topic !== "human");

/** The server gives the AI 20 seconds, then answers from FAQ mode. */
export const REPLY_TIMEOUT_MS = 35_000;

const line = (o: object) => `data: ${JSON.stringify(o)}\n\n`;

export function localReply(text: string, cards: ChatCard[], messageMetadata: ReplyMeta): Response {
  const id = crypto.randomUUID();
  const parts = [
    { type: "start", messageMetadata },
    { type: "text-start", id },
    { type: "text-delta", id, delta: text },
    { type: "text-end", id },
    ...cards.flatMap((card, i) => [
      { type: "tool-input-available", toolCallId: `${id}-${i}`, toolName: "card", input: {} },
      { type: "tool-output-available", toolCallId: `${id}-${i}`, output: { summary: "", card } },
    ]),
    { type: "finish" },
  ];
  return new Response(`${parts.map(line).join("")}data: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
}

/** Saved answers never cover a visitor's own order, booking or vehicle. */
export function offlineAnswer(question: string, saved: SavedAnswers): { text: string; cards: ChatCard[] } {
  const hit = /\d{4,}|@/.test(question) ? undefined : saved[matchIntent(question).topic];
  return hit ?? { text: "I can't look that up right now. Please try again in a minute, or email the team using the link below.", cards: [] };
}

export async function chatFetch(url: RequestInfo | URL, init: RequestInit | undefined, saved: SavedAnswers, send: typeof fetch = fetch, timeoutMs = REPLY_TIMEOUT_MS): Promise<Response> {
  try {
    const timeout = AbortSignal.timeout(timeoutMs);
    const res = await send(url, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
    const body = await res.text(); // the whole reply, so a cut connection counts as a failure
    if (res.ok && body.includes('"type":"finish"')) return new Response(body, { headers: { "content-type": "text/event-stream" } });
    // Our own short notices ("You're sending messages very quickly…") are written for visitors.
    if ((res.status === 400 || res.status === 429) && res.headers.get("content-type")?.startsWith("text/plain")) return localReply(body.slice(0, 300), [], { mode: "faq", reason: "notice" });
  } catch (e) {
    if (init?.signal?.aborted) throw e; // the visitor left
  }
  let question = "";
  try {
    question = String(JSON.parse(String(init?.body)).message ?? "");
  } catch {}
  const { text, cards } = offlineAnswer(question, saved);
  return localReply(text, cards, { mode: "faq", reason: "offline" });
}

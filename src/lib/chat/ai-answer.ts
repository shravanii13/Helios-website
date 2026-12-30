import "server-only";
import { isStepCount, streamText, type ModelMessage } from "ai";
import { MAX_STEPS, maxOutputTokens } from "./config";
import { ungrounded } from "./grounding";
import { noteFailure, type ChatModel, type FailReason } from "./model";
import type { buildTools, ToolResult } from "./tools";

export type AiAnswer = { tokensIn: number; tokensOut: number; tools: string[] } & (
  | { ok: true; text: string; results: ToolResult[] }
  | { ok: false; reason: FailReason }
);

/** Leaves time to answer from FAQ mode within the route's 30 seconds. */
const TIMEOUT_MS = 20_000;

/** The panel shows plain text, whatever the model was asked for. */
export const plain = (s: string) =>
  s
    .replace(/\*\*|__|`/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[*•-]\s+/gm, "- ")
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/\u2011/g, "-")
    .trim();

/**
 * One AI reply, finished and checked before any of it is shown. That way a rate
 * limit halfway through, or a price that isn't in the data, turns into a clean
 * FAQ answer instead of half a reply.
 */
export async function askModel({ chat, system, messages, tools }: { chat: ChatModel; system: string; messages: ModelMessage[]; tools: ReturnType<typeof buildTools> }): Promise<AiAnswer> {
  let error: unknown;
  const result = streamText({
    model: chat.model,
    instructions: { role: "system", content: system, providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } },
    messages,
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    maxOutputTokens: maxOutputTokens(),
    maxRetries: 0, // FAQ mode answers at once; a retry would only use up the limit
    abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    providerOptions: chat.providerOptions,
    onError: (e) => void (error ??= e.error),
  });
  await result.consumeStream({ onError: (e) => void (error ??= e) });
  const steps = await Promise.resolve(result.steps).catch((e) => ((error ??= e), []));

  const used = {
    tokensIn: steps.reduce((n, s) => n + (s.usage.inputTokens ?? 0), 0),
    tokensOut: steps.reduce((n, s) => n + (s.usage.outputTokens ?? 0), 0),
    tools: steps.flatMap((s) => s.toolCalls.map((c) => c.toolName as string)),
  };
  if (error) return { ok: false, reason: noteFailure(error), ...used };
  const last = steps.at(-1);
  const text = plain(last?.text ?? "");
  if (!text || last?.finishReason !== "stop") {
    console.error(`Chat: the model gave no complete answer (${last?.finishReason ?? "no steps"}). Answering from FAQ mode.`);
    return { ok: false, reason: "model", ...used };
  }
  const results = steps.flatMap((s) => s.toolResults.map((r) => r.output as ToolResult));
  const invented = ungrounded(text, `${system}\n${results.map((r) => r.summary).join("\n")}`);
  if (invented.length) {
    console.error(`Chat: blocked an answer with figures that aren't in the data (${invented.join(", ")}). Answering from FAQ mode.`);
    return { ok: false, reason: "ungrounded", ...used };
  }
  return { ok: true, text, results, ...used };
}

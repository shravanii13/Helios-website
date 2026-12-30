import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, wrapLanguageModel, type streamText } from "ai";
import { DEMO_MODE } from "@/lib/flags";
import { maxOutputTokens } from "./config";
import { limitedModel, mockModel } from "./mock-model";
import { chooseProvider, quotaFor, type ProviderChoice } from "./provider";
import { reserveQuota } from "./quota";

type StreamOptions = Parameters<typeof streamText>[0];
type Model = Parameters<typeof wrapLanguageModel>[0]["model"];
export type ChatModel = {
  /** Named in the panel, so visitors know who processes their messages. */
  label: string;
  modelId: string;
  model: Model;
  providerOptions?: StreamOptions["providerOptions"];
};

/** Thrown instead of calling the provider when our own limit is reached. */
export class QuotaError extends Error {
  name = "QuotaError";
}

const DOWN_MS = 5 * 60_000;
const downUntil = new Map<string, number>();
const logged = new Set<string>();
const logOnce = (message: string) => {
  if (logged.has(message)) return;
  logged.add(message);
  console.error(message);
};

function client({ id, model, apiKey }: ProviderChoice): Pick<ChatModel, "model" | "providerOptions"> {
  switch (id) {
    case "groq":
      return { model: createGroq({ apiKey })(model), providerOptions: model.includes("gpt-oss") ? { groq: { reasoningEffort: "low" } } : undefined };
    case "gemini":
      return { model: createOpenAICompatible({ name: "gemini", apiKey, baseURL: "https://generativelanguage.googleapis.com/v1beta/openai" })(model) };
    case "openrouter":
      return { model: createOpenAICompatible({ name: "openrouter", apiKey, baseURL: "https://openrouter.ai/api/v1" })(model) };
    case "anthropic":
      return { model: createAnthropic({ apiKey })(model), providerOptions: { anthropic: { thinking: { type: "disabled" }, effort: "low" } } };
  }
}

/** Counts every model call (a reply can take several) against the site-wide limits before it is made. */
function withQuota(choice: ProviderChoice, model: Model): Model {
  const limits = quotaFor(choice.id, process.env);
  if (!limits) return model;
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ doStream, params }) => {
        const estimate = Math.ceil((JSON.stringify(params.prompt).length + JSON.stringify(params.tools ?? []).length) / 4) + maxOutputTokens();
        const quota = await reserveQuota(choice.id, estimate, limits);
        if (!quota) throw new QuotaError("site-wide chat limit reached");
        const { stream, ...rest } = await doStream();
        return {
          ...rest,
          stream: stream.pipeThrough(
            new TransformStream({
              async transform(part, controller) {
                if (part.type === "finish") {
                  // Groq doesn't count cached prompt tokens towards its limits.
                  const used = (part.usage.inputTokens.noCache ?? part.usage.inputTokens.total ?? 0) + (part.usage.outputTokens.total ?? 0);
                  if (used) await quota.settle(used);
                }
                controller.enqueue(part);
              },
            }),
          ),
        };
      },
    },
  });
}

/**
 * The model to answer with, or null: the chat then runs in FAQ mode (faq-mode.ts).
 * Tests use the mock, and can ask for FAQ mode or a rate-limited model with the
 * header `x-chat-mode: faq | limited`.
 */
export function chatModel(headers?: Headers): ChatModel | null {
  if (process.env.CHAT_MOCK === "1" && DEMO_MODE) {
    const mode = headers?.get("x-chat-mode");
    return mode === "faq" ? null : { label: "Groq", modelId: "mock", model: mode === "limited" ? limitedModel() : mockModel() };
  }
  const r = chooseProvider(process.env);
  if (!r.ok) {
    logOnce(`Chat: running in FAQ mode because ${r.problem}.`);
    return null;
  }
  const { id, label, model: modelId } = r.choice;
  if ((downUntil.get(`${id}/${modelId}`) ?? 0) > Date.now()) return null;
  const c = client(r.choice);
  return { label, modelId, ...c, model: withQuota(r.choice, c.model) };
}

export type FailReason = "limit" | "model" | "ungrounded";

/**
 * Why a call failed, and a log line that never includes the key or what the
 * customer wrote. A bad key or model name can't fix itself, so the provider is
 * left alone for a few minutes instead of being asked on every message.
 */
export function noteFailure(error: unknown): FailReason {
  if (error instanceof QuotaError) return "limit";
  if (!APICallError.isInstance(error)) {
    console.error(`Chat: the model call failed (${error instanceof Error ? error.name : "unknown error"}). Answering from FAQ mode.`);
    return "model";
  }
  const status = error.statusCode;
  if (status === 429 || status === 413) {
    console.warn(`Chat: the AI provider's rate limit was hit (${status}). Answering from FAQ mode.`);
    return "limit";
  }
  const r = chooseProvider(process.env);
  const where = r.ok ? `${r.choice.id} model "${r.choice.model}"` : "the model";
  const code = /"code"\s*:\s*"([\w.-]{1,60})"/.exec(error.responseBody ?? "")?.[1];
  if (r.ok && (status === 401 || status === 403 || status === 404 || code === "model_decommissioned" || code === "model_not_found")) {
    downUntil.set(`${r.choice.id}/${r.choice.model}`, Date.now() + DOWN_MS);
    const why = status === 401 || status === 403 ? "the API key was refused: check the key for CHAT_PROVIDER" : "it doesn't exist or has been retired: check CHAT_MODEL";
    console.error(`Chat: can't use ${where}; ${why}. Running in FAQ mode and retrying in 5 minutes.`);
  } else {
    console.error(`Chat: ${where} returned an error (${status ?? "no response"}${code ? `, ${code}` : ""}). Answering from FAQ mode.`);
  }
  return "model";
}

/** Tests only. */
export const resetChatModelState = () => {
  downUntil.clear();
  logged.clear();
};

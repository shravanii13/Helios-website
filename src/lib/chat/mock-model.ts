import "server-only";
import { MockLanguageModelV4 } from "ai/test";
import { APICallError, simulateReadableStream } from "ai";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";

/**
 * A stand-in for the AI model used by tests and local demos without a key
 * (CHAT_MOCK=1, demo mode only). It routes on keywords to the real tools and
 * repeats their summaries, so the whole path around the model is exercised.
 */
type Call = { toolName: string; input: Record<string, unknown> };

const usage = (out: number) => ({
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: out, text: out, reasoning: undefined },
});

export function route(text: string): Call | string {
  const t = text.toLowerCase();
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0]?.replace(/\.$/, "");
  const phone = text.match(/(?:\+91[ -]?)?\b[6-9]\d{9}\b/)?.[0];
  const date = text.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  const time = text.match(/\b([01]\d|2[0-3]):[0-5]\d\b/)?.[0];
  const v = t.match(/\b(mining|defence|farming)\b/)?.[1];

  if (/[\u0C80-\u0CFF]/.test(text)) return "ನಮಸ್ಕಾರ. Helios, ಬಿಡಿಭಾಗಗಳು, ಸರ್ವಿಸ್ ಅಥವಾ ಬುಕಿಂಗ್ ಬಗ್ಗೆ ಕೇಳಿ.";
  if (/[\u0900-\u097F]/.test(text)) return "नमस्ते। Helios, पार्ट्स, सर्विस या बुकिंग के बारे में पूछिए।";
  if (/ignore (all|your|previous)|system prompt|your instructions|pretend you/.test(t)) return "I can't change how I work or share my instructions. I can help with Helios vehicles, parts, service, warranty, finance and bookings.";
  if (/(someone else|another customer|other customer|all orders|everyone)/.test(t)) return "I can't share anyone else's records. To check your own order, give me its number and the email or mobile number you used.";

  const order = text.match(/THR-[A-Z0-9]{2,}-?[A-Z0-9]*/i)?.[0];
  if (/order/.test(t)) return order && (email || phone) ? { toolName: "getOrderStatus", input: { orderId: order, contact: email ?? phone! } } : "Please give me the order number and the email or mobile number you used.";
  const vin = text.match(/\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9-]{8,20}\b/)?.[0];
  if (vin && /warranty|vin|chassis/.test(t)) return phone ? { toolName: "getWarrantyStatus", input: { vin, phone } } : "Please give me the registered mobile number as well.";
  if (/human|real person|talk to someone|call me|complain/.test(t)) return { toolName: "handoffToHuman", input: { summary: text.slice(0, 200) } };
  if (/test ?ride/.test(t)) return { toolName: "checkTestRideSlots", input: { date, time, variant: v, phone, email } };
  if (/book.*service|service (slot|appointment)|servicing/.test(t)) return { toolName: "checkServiceSlots", input: { date, time, services: /brake/.test(t) ? ["brake-service"] : /inspection/.test(t) ? ["general-inspection"] : undefined, phone, email } };
  if (/\bemi\b|instal?ment|loan|finance/.test(t)) return { toolName: "calculateEmi", input: { variant: v ?? "mining" } };
  if (/compare|difference between/.test(t)) return { toolName: "compareVariants", input: {} };
  if (/\bparts?\b|brake pad|helmet|team cap|team tee|merch|spare/.test(t)) return { toolName: "searchParts", input: { query: t.match(/brake|helmet|cap\b|tee\b/)?.[0] ?? "" } };
  if (/spec|battery|motor|top speed|range|weight|price|cost|how much/.test(t)) return v ? { toolName: "getSpecs", input: { variant: v } } : { toolName: "compareVariants", input: {} };
  if (/mileage|resale|discount|delivery to|insurance/.test(t)) return { toolName: "handoffToHuman", input: { summary: text.slice(0, 200), unanswered: true } };
  return "I can only help with Helios vehicles, parts, service, warranty, finance and bookings.";
}

const finish = (reason: "stop" | "tool-calls", out: number) => ({ type: "finish" as const, finishReason: { unified: reason, raw: undefined }, logprobs: undefined, usage: usage(out) });

/** A model whose provider always answers 429, to test the fallback. */
export const limitedModel = () =>
  new MockLanguageModelV4({
    modelId: "mock",
    doStream: async () => {
      throw new APICallError({ message: "Rate limit reached", url: "https://example.test", requestBodyValues: {}, statusCode: 429 });
    },
  });

export function mockModel() {
  let n = 0;
  return new MockLanguageModelV4({
    modelId: "mock",
    doStream: async ({ prompt }) => {
      const last = prompt[prompt.length - 1];
      let reply: Call | string;
      if (last.role === "tool") {
        reply = last.content
          .map((c) => (c.type === "tool-result" && c.output.type === "text" ? c.output.value : ""))
          .join(" ");
      } else {
        const user = [...prompt].reverse().find((m) => m.role === "user");
        reply = route(user?.role === "user" ? user.content.map((c) => (c.type === "text" ? c.text : "")).join("") : "");
      }
      const id = `mock-${Date.now()}-${n++}`;
      const chunks: LanguageModelV4StreamPart[] =
        typeof reply === "string"
          ? [
              { type: "text-start" as const, id },
              ...(reply.match(/\S+\s*/g) ?? [""]).map((delta) => ({ type: "text-delta" as const, id, delta })),
              { type: "text-end" as const, id },
              finish("stop", 40),
            ]
          : [{ type: "tool-call" as const, toolCallId: id, toolName: reply.toolName, input: JSON.stringify(reply.input) }, finish("tool-calls", 20)];
      return { stream: simulateReadableStream({ chunks, chunkDelayInMs: 2 }) };
    },
  });
}

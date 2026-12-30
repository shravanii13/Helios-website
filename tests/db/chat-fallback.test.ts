import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tool } from "ai";
import { z } from "zod";
import { askModel } from "@/lib/chat/ai-answer";
import { chatModel, resetChatModelState } from "@/lib/chat/model";
import { reserveQuota } from "@/lib/chat/quota";
import { buildTools } from "@/lib/chat/tools";
import { db } from "@/lib/db";

/** The real Groq client against a stand-in for its HTTP API: no key, no network. */
const KEY = "gsk_test-only-not-a-key";
const clean = () => db.rateLimit.deleteMany({ where: { key: { startsWith: "chat-", endsWith: ":gemini" } } });
const saved: { key: string; windowStart: Date; count: number }[] = [];

const sse = (...chunks: object[]) => new Response([...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"].join(""), { headers: { "content-type": "text/event-stream" } });
const say = (content: string) =>
  sse({ id: "1", created: 1, model: "m", choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }] }, { id: "1", created: 1, model: "m", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 } });
const callTool = (name: string, args: object) =>
  sse({ id: "1", created: 1, model: "m", choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: "c1", type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: null }] }, { id: "1", created: 1, model: "m", choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] });
const refuse = (status: number, code: string) => Response.json({ error: { message: `no ${KEY}`, type: "x", code } }, { status });

const tools = { getSpecs: tool({ inputSchema: z.object({}), execute: async () => ({ summary: "Mining: ₹7.2 L." }) }) } as unknown as ReturnType<typeof buildTools>;
const ask = () => askModel({ chat: chatModel()!, system: "Prices: Defence ₹7.8 L.", messages: [{ role: "user", content: "private words" }], tools });
const logs = () => [vi.mocked(console.error).mock.calls, vi.mocked(console.warn).mock.calls].flat(2).join("\n");

beforeEach(async () => {
  // Keep today's real Groq counts: they protect the free tier after the tests too.
  saved.push(...(await db.rateLimit.findMany({ where: { key: { startsWith: "chat-", endsWith: ":groq" } } })));
  await db.rateLimit.deleteMany({ where: { key: { startsWith: "chat-", endsWith: ":groq" } } });
  vi.stubEnv("CHAT_MOCK", "");
  vi.stubEnv("CHAT_PROVIDER", "");
  vi.stubEnv("CHAT_MODEL", "");
  vi.stubEnv("GROQ_API_KEY", KEY);
  for (const v of ["CALLS_PER_MINUTE", "TOKENS_PER_MINUTE", "CALLS_PER_DAY", "TOKENS_PER_DAY"]) vi.stubEnv(`CHAT_MAX_${v}`, "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  resetChatModelState();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await db.rateLimit.deleteMany({ where: { key: { startsWith: "chat-", endsWith: ":groq" } } });
  if (saved.length) await db.rateLimit.createMany({ data: saved.splice(0).map(({ key, windowStart, count }) => ({ key, windowStart, count })) });
});
afterAll(clean);

describe("AI answers and falling back", () => {
  it("asks Groq for openai/gpt-oss-120b, runs a tool and returns the checked answer", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(callTool("getSpecs", {})).mockResolvedValueOnce(say("**Mining** costs ₹7.2 L."));
    vi.stubGlobal("fetch", fetch);
    expect(await ask()).toMatchObject({ ok: true, text: "Mining costs ₹7.2 L.", tools: ["getSpecs"] });
    expect(String(fetch.mock.calls[0][0])).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ model: "openai/gpt-oss-120b" });
  });

  it("no key means FAQ mode, with the reason logged", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    expect(chatModel()).toBeNull();
    expect(logs()).toContain("GROQ_API_KEY is not set");
  });

  it("a 429 falls back at once, without retrying", async () => {
    const fetch = vi.fn().mockImplementation(async () => refuse(429, "rate_limit_exceeded"));
    vi.stubGlobal("fetch", fetch);
    expect(await ask()).toMatchObject({ ok: false, reason: "limit" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(chatModel()).not.toBeNull(); // the next message may try again
  });

  it("a 429 after a tool call falls back too", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(callTool("getSpecs", {})).mockResolvedValueOnce(refuse(429, "rate_limit_exceeded")));
    expect(await ask()).toMatchObject({ ok: false, reason: "limit" });
  });

  it("a wrong or retired model is logged clearly and left alone for a while", async () => {
    vi.stubEnv("CHAT_MODEL", "openai/retired");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(refuse(404, "model_not_found")));
    expect(await ask()).toMatchObject({ ok: false, reason: "model" });
    expect(logs()).toContain('groq model "openai/retired"');
    expect(logs()).toContain("check CHAT_MODEL");
    expect(chatModel()).toBeNull();
  });

  it("never logs the key or the customer's words", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(refuse(401, "invalid_api_key")));
    expect(await ask()).toMatchObject({ ok: false, reason: "model" });
    expect(logs()).toContain("the API key was refused");
    expect(logs()).not.toContain(KEY);
    expect(logs()).not.toContain("private words");
  });

  it("falls back when the provider is unreachable or broken", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    expect(await ask()).toMatchObject({ ok: false, reason: "model" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>down</html>", { status: 503 })));
    expect(await ask()).toMatchObject({ ok: false, reason: "model" });
    expect(logs()).not.toContain(KEY);
  });

  it("blocks an invented price", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(say("Mining costs ₹6.9 L.")));
    expect(await ask()).toMatchObject({ ok: false, reason: "ungrounded" });
  });

  it("stops at our own limit without calling Groq", async () => {
    vi.stubEnv("CHAT_MAX_CALLS_PER_MINUTE", "1");
    const fetch = vi.fn().mockImplementation(async () => say("Hello."));
    vi.stubGlobal("fetch", fetch);
    // Two of three calls in a row share a minute, whenever the clock turns over.
    const replies = [await ask(), await ask(), await ask()];
    expect(replies.some((r) => !r.ok && r.reason === "limit")).toBe(true);
    expect(fetch.mock.calls.length).toBeLessThan(3);
  });
});

describe("site-wide quota", () => {
  it("books nothing when a limit would be passed, and swaps estimates for real use", async () => {
    await clean();
    const now = Date.UTC(2020, 0, 1);
    const q = { callsPerMinute: 5, tokensPerMinute: 100, callsPerDay: 5, tokensPerDay: 150 };
    const first = await reserveQuota("gemini", 80, q, now);
    expect(await reserveQuota("gemini", 80, q, now)).toBeNull();
    await first!.settle(10);
    expect(await reserveQuota("gemini", 80, q, now)).not.toBeNull();
    const rows = await db.rateLimit.findMany({ where: { key: { startsWith: "chat-", endsWith: ":gemini" } } });
    expect(Object.fromEntries(rows.map((r) => [r.key.split(":")[0], r.count]))).toEqual({ "chat-calls-min": 2, "chat-tokens-min": 90, "chat-calls-day": 2, "chat-tokens-day": 90 });
  });
});

describe("what the AI provider sees of a tool result", () => {
  it("gets the summary only, never the card with contact details", async () => {
    const t = buildTools({ ipHash: "t", question: "", sessionId: "t" }).checkTestRideSlots;
    const output = { summary: "10:00 is free.", card: { type: "booking" as const, name: "Asha", phone: "+919812345678", email: "asha@example.com" } };
    const seen = await (t as unknown as { toModelOutput: (o: object) => unknown }).toModelOutput({ output });
    expect(seen).toEqual({ type: "text", value: "10:00 is free." });
  });
});

/** Chat limits and pricing. Everything tunable comes from env (.env.example). */
const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return v && Number.isFinite(n) && n >= 0 ? n : fallback;
};

export const maxOutputTokens = () => num(process.env.CHAT_MAX_OUTPUT_TOKENS, 600) || 600;
export const dailyCapUsd = () => num(process.env.CHAT_DAILY_SPEND_CAP_USD, 2);

export const MAX_INPUT_CHARS = 1000;
export const MAX_STEPS = 4; // model calls per reply, including tool round trips
export const HISTORY_MESSAGES = 12;
export const RETENTION_DAYS = 30;
/**
 * Sent with each reply. `reason` is set when the AI was on but FAQ mode had to answer.
 * The panel itself adds "offline" (the server didn't answer) and "notice" (it refused, politely).
 */
export type ReplyMeta = { mode: "ai" | "faq"; reason?: "limit" | "model" | "ungrounded" | "offline" | "notice" };
export const LIMITS = {
  perIp: { limit: 30, windowSeconds: 600 },
  perSession: { limit: 40, windowSeconds: 3600 },
  /** AI replies per visitor. Past these, the visitor still gets FAQ answers. */
  aiPerIp: { limit: 6, windowSeconds: 600 },
  aiPerIpDay: { limit: 15, windowSeconds: 24 * 3600 },
  lookupsPerIp: { limit: 10, windowSeconds: 600 },
};

/**
 * US dollars per million tokens, which is also micro-dollars per token.
 * Free-tier use is counted as if it were paid for. An unknown model is priced high so the cap errs on the safe side.
 */
const PRICES: Record<string, { in: number; out: number }> = {
  mock: { in: 0, out: 0 },
  "openai/gpt-oss-120b": { in: 0.15, out: 0.6 },
  "openai/gpt-oss-20b": { in: 0.075, out: 0.3 },
  "gemini-3.5-flash-lite": { in: 0.3, out: 2.5 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  "claude-haiku-4-5": { in: 1, out: 5 },
  "claude-sonnet-5-6": { in: 2, out: 10 },
  "claude-opus-5-6": { in: 4, out: 20 },
};
export function costMicros(tokensIn: number, tokensOut: number, model: string) {
  const p = PRICES[model] ?? { in: 10, out: 50 };
  // 1.25x on input covers prompt-cache writes; cache reads are cheaper than this.
  return Math.ceil(tokensIn * p.in * 1.25 + tokensOut * p.out);
}

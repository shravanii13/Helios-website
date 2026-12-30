/**
 * Which AI service answers the chat. Pure (reads only the env it is given), so it
 * can be tested without keys. The clients themselves are made in model.ts.
 */
export const PROVIDERS = {
  groq: { label: "Groq", keyVar: "GROQ_API_KEY", defaultModel: "openai/gpt-oss-120b" },
  gemini: { label: "Google Gemini", keyVar: "GEMINI_API_KEY", defaultModel: "gemini-3.5-flash-lite" },
  openrouter: { label: "OpenRouter", keyVar: "OPENROUTER_API_KEY", defaultModel: "openai/gpt-oss-120b" },
  anthropic: { label: "Anthropic", keyVar: "ANTHROPIC_API_KEY", defaultModel: "claude-haiku-5-5" },
} as const;
export type ProviderId = keyof typeof PROVIDERS;
export const DEFAULT_PROVIDER: ProviderId = "groq";

type Env = Record<string, string | undefined>;
export type ProviderChoice = { id: ProviderId; label: string; model: string; apiKey: string };

/** `problem` says why the chat has to run in FAQ mode. It never contains the key. */
export function chooseProvider(env: Env): { ok: true; choice: ProviderChoice } | { ok: false; problem: string } {
  const id = (env.CHAT_PROVIDER?.trim().toLowerCase() || DEFAULT_PROVIDER) as ProviderId;
  if (!Object.hasOwn(PROVIDERS, id)) return { ok: false, problem: `CHAT_PROVIDER must be one of ${Object.keys(PROVIDERS).join(", ")}` };
  const p = PROVIDERS[id];
  const apiKey = env[p.keyVar]?.trim();
  if (!apiKey) return { ok: false, problem: `${p.keyVar} is not set` };
  return { ok: true, choice: { id, label: p.label, model: env.CHAT_MODEL?.trim() || p.defaultModel, apiKey } };
}

/** The service named on the privacy page, whether or not its key is set yet. */
export function providerLabel(env: Env) {
  const id = env.CHAT_PROVIDER?.trim().toLowerCase() || DEFAULT_PROVIDER;
  return Object.hasOwn(PROVIDERS, id) ? PROVIDERS[id as ProviderId].label : PROVIDERS[DEFAULT_PROVIDER].label;
}

/**
 * Site-wide limits on calls to the AI provider, kept below its free tier so
 * visitors get a clean FAQ answer rather than the provider's refusal.
 * Groq's free tier for openai/gpt-oss-120b (checked 26 December 2026): 10 requests
 * and 8,000 tokens a minute, 100 requests and 200,000 tokens a day.
 */
export type Quota = { callsPerMinute: number; tokensPerMinute: number; callsPerDay: number; tokensPerDay: number };
export const FREE_TIER: Quota = { callsPerMinute: 8, tokensPerMinute: 7_500, callsPerDay: 90, tokensPerDay: 180_000 };

const num = (v: string | undefined, fallback: number) => (v && Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : fallback);

/** Anthropic has no free tier: only the daily spend cap applies there. */
export function quotaFor(provider: ProviderId, env: Record<string, string | undefined>): Quota | null {
  if (provider === "anthropic") return null;
  return {
    callsPerMinute: num(env.CHAT_MAX_CALLS_PER_MINUTE, FREE_TIER.callsPerMinute),
    tokensPerMinute: num(env.CHAT_MAX_TOKENS_PER_MINUTE, FREE_TIER.tokensPerMinute),
    callsPerDay: num(env.CHAT_MAX_CALLS_PER_DAY, FREE_TIER.callsPerDay),
    tokensPerDay: num(env.CHAT_MAX_TOKENS_PER_DAY, FREE_TIER.tokensPerDay),
  };
}

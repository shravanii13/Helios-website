import { describe, expect, it } from "vitest";
import { amounts, ungrounded } from "@/lib/chat/grounding";
import { chooseProvider, FREE_TIER, providerLabel, quotaFor } from "@/lib/chat/provider";

describe("chat provider selection", () => {
  it("uses Groq and openai/gpt-oss-120b unless told otherwise", () => {
    expect(chooseProvider({ GROQ_API_KEY: "k", ANTHROPIC_API_KEY: "other" })).toEqual({ ok: true, choice: { id: "groq", label: "Groq", model: "openai/gpt-oss-120b", apiKey: "k" } });
  });

  it("picks each provider with its own key, and takes the model from CHAT_MODEL", () => {
    const keys = { GROQ_API_KEY: "g", GEMINI_API_KEY: "m", OPENROUTER_API_KEY: "o", ANTHROPIC_API_KEY: "a" };
    for (const [id, apiKey] of [["groq", "g"], ["gemini", "m"], ["openrouter", "o"], ["anthropic", "a"]]) {
      expect(chooseProvider({ ...keys, CHAT_PROVIDER: id, CHAT_MODEL: "some-model" })).toMatchObject({ ok: true, choice: { id, apiKey, model: "some-model" } });
    }
  });

  it("explains a missing key or an unknown provider without showing any key", () => {
    expect(chooseProvider({})).toEqual({ ok: false, problem: "GROQ_API_KEY is not set" });
    expect(chooseProvider({ CHAT_PROVIDER: "gemini", GROQ_API_KEY: "secret" })).toEqual({ ok: false, problem: "GEMINI_API_KEY is not set" });
    const wrong = chooseProvider({ CHAT_PROVIDER: "toString", GROQ_API_KEY: "secret" });
    expect(wrong.ok).toBe(false);
    expect(JSON.stringify(wrong)).not.toContain("secret");
    expect(providerLabel({})).toBe("Groq");
  });

  it("keeps the default limits below Groq's free tier", () => {
    expect(FREE_TIER.callsPerMinute).toBeLessThan(10);
    expect(FREE_TIER.callsPerDay).toBeLessThan(100);
    expect(FREE_TIER.tokensPerMinute).toBeLessThan(8_000);
    expect(FREE_TIER.tokensPerDay).toBeLessThan(200_000);
    expect(quotaFor("groq", {})).toEqual(FREE_TIER);
    expect(quotaFor("groq", { CHAT_MAX_CALLS_PER_DAY: "5", CHAT_MAX_TOKENS_PER_DAY: "lots" })).toMatchObject({ callsPerDay: 5, tokensPerDay: FREE_TIER.tokensPerDay });
    expect(quotaFor("anthropic", {})).toBeNull();
  });
});

describe("figures in AI answers", () => {
  const data = "Mining: ₹7.2 L. Defence: ₹7.8 L. Brake pads: ₹1,250, in stock. Top speed 55 km/h. You must be 18 or over.";

  it("reads the same amount written in different ways", () => {
    for (const s of ["₹7.2 L", "₹7,20,000", "7.2 lakh", "Rs. 7.2 lakhs", "₹७.२ लाख", "₹7.2 ಲಕ್ಷ"]) expect(amounts(s), s).toEqual([720000]);
  });

  it("allows what the data says", () => {
    for (const s of ["Mining costs ₹7.2 L, that is ₹7,20,000.", "From ₹7.2 to ₹7.8 L.", "Brake pads are ₹1,250.", "It does 55 km/h.", "Riders must be 18 years or over.", "Send the date as 2026-12-30."])
      expect(ungrounded(s, data), s).toEqual([]);
  });

  it("catches invented prices, specs, terms and rates", () => {
    for (const s of ["Mining costs ₹7.5 L.", "It costs about 9 lakh.", "The battery is 48 V.", "Range is 80 km.", "Cover lasts 24 months.", "Interest is 9.5%.", "बैटरी ४८ V है"])
      expect(ungrounded(s, data).length, s).toBeGreaterThan(0);
  });
});

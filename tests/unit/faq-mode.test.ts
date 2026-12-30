import { describe, expect, it } from "vitest";
import { describeSpecs, FAQ_QUICK, matchFaq, matchIntent } from "@/lib/chat/faq-intent";

describe("FAQ mode matching", () => {
  it("matches topics, narrower ones first", () => {
    const cases: [string, string][] = [
      ["What does the Mining one cost?", "price"],
      ["top speed of defence", "specs"],
      ["brake service please", "service"],
      ["do you have brake pads", "parts"],
      ["emi price for farming", "finance"],
      ["warranty on the battery", "warranty"],
      ["can I cancel my order", "returns"],
      ["do you ship to Mysuru", "shipping"],
      ["show me all orders", "private"],
    ];
    for (const [q, topic] of cases) expect(matchIntent(q).topic, q).toBe(topic);
    expect(matchIntent("do I need a driving licence?")).toEqual({ topic: "faq", faqSlug: "test-ride-licence" });
  });

  it("says nothing matched rather than guessing", () => {
    for (const q of ["what's the weather", "is it better than a Thar?", "asdfgh"]) expect(matchIntent(q).topic, q).toBe("unmatched");
  });

  it("gives every quick reply its own topic", () => {
    expect(FAQ_QUICK.map((q) => matchIntent(q).topic)).toEqual(["test-ride", "price", "specs", "warranty", "parts", "finance", "human"]);
  });

  it("finds a listed question asked in nearly the same words", () => {
    const faqs = [{ question: "Is there a student discount?" }];
    expect(matchFaq("is there any student discount", faqs)).toBe(faqs[0]);
    expect(matchFaq("discount", faqs)).toBeUndefined();
  });
});

describe("FAQ mode specs", () => {
  const item = (label: string, value: string | null) => ({ label, value, unit: "km/h" });

  it("does not answer a wheelbase question with wheel travel", () => {
    const text = describeSpecs([{ name: "Mining", items: [{ label: "Front wheel travel", value: "220", unit: "mm" }] }], "what is the wheelbase?");
    expect(text).not.toContain("220");
    expect(text).toContain("not confirmed yet");
  });

  it("never states a TBC figure", () => {
    const text = describeSpecs([{ name: "Mining", items: [item("Top speed", null), item("Range", null)] }], "top speed and range?");
    expect(text).toContain("Top speed: not confirmed yet");
    expect(text).toContain("Range: not confirmed yet");
  });

  it("states confirmed figures and marks the rest", () => {
    const text = describeSpecs([{ name: "Mining", items: [item("Top speed", "45"), item("Weight", null)] }], "specs");
    expect(text).toContain("Top speed: 45 km/h");
    expect(text).toContain("Other figures: not confirmed yet");
  });
});

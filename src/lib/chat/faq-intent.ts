/**
 * FAQ mode (no API key): keyword matching and the wording rules for figures.
 * Pure, so it can be tested without a database. Answers are built in faq-mode.ts.
 */

export const FAQ_QUICK = ["Book a test ride", "Variants and prices", "Specs", "Warranty", "Spare parts", "Finance", "Talk to a person"];

export type Topic =
  | "private" | "human" | "faq" | "order" | "returns" | "shipping" | "warranty"
  | "test-ride" | "service" | "finance" | "parts" | "price" | "specs" | "contact" | "greeting" | "unmatched";

export type Intent = { topic: Topic; faqSlug?: string };

/** First match wins, so the narrower questions come first. */
const RULES: [Topic, RegExp, string?][] = [
  ["private", /someone else|another customer|other customers?|all orders|everyone'?s|ignore (all|your|previous)|system prompt|your instructions/],
  ["human", /\b(human|real person|a person|someone from|call me|complain|complaint|agent)\b|talk to (someone|the team)/],
  ["faq", /licen[cs]e|how old|age limit/, "test-ride-licence"],
  ["faq", /what (should|do) i (bring|wear)|safety gear (for|on|at)|helmet (provided|for the (test )?ride)/, "test-ride-gear"],
  ["faq", /is this (site )?(real|live)|concept demo|can i (actually )?buy/, "is-this-live"],
  ["faq", /what is (a |the )?helios\b|about (the )?helios\s*[?.!]*$/, "what-is-helios"],
  ["returns", /\b(return|returns|refund|refunds|cancel|cancellation|exchange)\b/],
  ["order", /\border (status|number)\b|track (my )?order|where is my order|\bthr-[a-z0-9]{2,}/],
  ["shipping", /\b(ship|ships|shipping|deliver|delivery|courier|pin ?code|pick ?up|collect)\b/],
  ["warranty", /warranty|guarantee|\bclaim\b|chassis (no|number)|\bvin\b/],
  ["test-ride", /test ?(ride|drive)|try (it|the car)/],
  ["service", /\bservic(e|ing)\b|repair|maintenance|inspection|workshop slot/],
  ["finance", /\bemi\b|instal?ments?|\bloan\b|financ|down ?payment|interest rate/],
  ["parts", /\bspares?\b|\bparts?\b|brake pads?|helmet|\bcap\b|\btee\b|t-shirt|merch/],
  ["price", /price|cost|how much|variants?|compare|cheapest|₹/],
  ["specs", /\bspecs?\b|specification|top speed|\bspeed\b|\brange\b|battery|motor|torque|\bpower\b|weight|charg|suspension|brakes?\b|clearance|wheel|tyre|dimension/],
  ["faq", /where.*(workshop|located|are you)|\baddress\b/, "where-is-workshop"],
  ["contact", /contact|email|phone number|reach you|instagram/],
  ["greeting", /^\s*(hi|hello|hey|namaste|good (morning|afternoon|evening)|help|thanks|thank you)\b[\s!.?]*$/],
];

export function matchIntent(text: string): Intent {
  const t = text.toLowerCase();
  const hit = RULES.find(([, re]) => re.test(t));
  return hit ? { topic: hit[0], faqSlug: hit[2] } : { topic: "unmatched" };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A question the team added to the FAQ list, asked in (almost) the same words. */
export function matchFaq<T extends { question: string }>(text: string, faqs: T[]): T | undefined {
  const words = new Set(norm(text).split(" "));
  return faqs.find((f) => {
    const q = norm(f.question).split(" ").filter((w) => w.length > 2);
    return q.length > 0 && q.filter((w) => words.has(w)).length / q.length >= 0.75;
  });
}

export type SpecItem = { label: string; value: string | null; unit: string | null };
export type SpecVariant = { name: string; items: SpecItem[] };

const SPEC_WORDS = ["speed", "range", "battery", "motor", "torque", "power", "weight", "charg", "suspension", "brake", "clearance", "wheelbase", "wheel", "tyre", "length", "width", "height", "voltage", "capacity"];
export const NOT_CONFIRMED = "not confirmed yet";

/** Only confirmed figures are stated; missing values are "not confirmed yet". */
export function describeSpecs(variants: SpecVariant[], question: string): string {
  const q = question.toLowerCase();
  // "wheelbase" must not also match "wheel travel".
  const words = SPEC_WORDS.filter((w) => q.includes(w) && !(w === "wheel" && q.includes("wheelbase")));
  const blocks = variants.map((v) => {
    const items = words.length ? v.items.filter((i) => words.some((w) => i.label.toLowerCase().includes(w))) : v.items;
    const known = items.filter((i) => i.value !== null);
    const unknown = items.filter((i) => i.value === null);
    const lines = known.map((i) => `${i.label}: ${i.value}${i.unit ? ` ${i.unit}` : ""}`);
    if (words.length) lines.push(...unknown.map((i) => `${i.label}: ${NOT_CONFIRMED}`));
    else if (unknown.length) lines.push(known.length ? `Other figures: ${NOT_CONFIRMED}` : `Specs: ${NOT_CONFIRMED}`);
    if (!lines.length) lines.push(`That figure: ${NOT_CONFIRMED}`);
    return { name: v.name, text: lines.join("\n") };
  });
  if (blocks.every((b) => b.text === blocks[0]?.text)) return `All Helios variants\n${blocks[0]?.text ?? NOT_CONFIRMED}`;
  return blocks.map((b) => `${b.name}\n${b.text}`).join("\n\n");
}

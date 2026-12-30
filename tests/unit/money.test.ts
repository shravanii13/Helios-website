import { describe, expect, it } from "vitest";
import { formatINR, formatLakh, parseRupeesToPaise } from "@/lib/money";

describe("formatINR", () => {
  it("uses Indian digit grouping and drops paise on whole rupees", () => {
    expect(formatINR(12345600)).toBe("₹1,23,456");
    expect(formatINR(45000000)).toBe("₹4,50,000");
    expect(formatINR(0)).toBe("₹0");
  });

  it("shows two decimals when there are paise", () => {
    expect(formatINR(59950)).toBe("₹599.50");
    expect(formatINR(1)).toBe("₹0.01");
  });

  it("rejects non-integer paise", () => {
    expect(() => formatINR(10.5)).toThrow(TypeError);
  });
});

describe("formatLakh", () => {
  it("shows vehicle prices in lakh", () => {
    expect(formatLakh(72000000)).toBe("₹7.2 L");
    expect(formatLakh(78000000)).toBe("₹7.8 L");
    expect(formatLakh(65000000)).toBe("₹6.5 L");
  });
  it("writes the full amount rather than rounding it", () => {
    expect(formatLakh(72050000)).toBe("₹7,20,500");
    expect(formatLakh(9900000)).toBe("₹99,000");
  });
});

describe("parseRupeesToPaise", () => {
  it("parses rupee strings with grouping and symbols", () => {
    expect(parseRupeesToPaise("₹ 1,23,456")).toBe(12345600);
    expect(parseRupeesToPaise("599.5")).toBe(59950);
    expect(parseRupeesToPaise(450000)).toBe(45000000);
  });

  it("returns null for junk", () => {
    expect(parseRupeesToPaise("abc")).toBeNull();
    expect(parseRupeesToPaise("1.234")).toBeNull();
    expect(parseRupeesToPaise("-5")).toBeNull();
  });
});

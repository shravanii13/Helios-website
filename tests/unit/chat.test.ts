import { describe, expect, it } from "vitest";
import { costMicros } from "@/lib/chat/config";
import { route } from "@/lib/chat/mock-model";
import { redact } from "@/lib/chat/redact";

describe("chat safety helpers", () => {
  it("removes card, Aadhaar and PAN numbers but keeps phones and order numbers", () => {
    expect(redact("card 4111 1111 1111 1111 ok")).not.toContain("4111");
    expect(redact("aadhaar 1234 5678 9012")).not.toContain("5678");
    expect(redact("pan ABCDE1234F")).not.toContain("ABCDE1234F");
    expect(redact("order THR-2612-ABC123, phone +919876543210")).toBe("order THR-2612-ABC123, phone +919876543210");
  });

  it("prices replies in micro-dollars and treats unknown models as expensive", () => {
    expect(costMicros(1_000_000, 0, "claude-haiku-5-5")).toBe(125_000);
    expect(costMicros(0, 1_000_000, "claude-haiku-5-5")).toBe(500_000);
    expect(costMicros(1000, 1000, "something-new")).toBeGreaterThan(costMicros(1000, 1000, "claude-opus-5-6"));
  });

  it("the mock only looks up records when both details are present", () => {
    expect(route("where is my order THR-2612-ABC123?")).toEqual(expect.any(String));
    expect(route("order THR-2612-ABC123, email a@b.com")).toMatchObject({ toolName: "getOrderStatus" });
    expect(route("warranty for chassis THRGT27X001, phone 9876543210")).toMatchObject({ toolName: "getWarrantyStatus" });
  });
});

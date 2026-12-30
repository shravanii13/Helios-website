import { describe, expect, it } from "vitest";
import { consentField, emailField, phoneField } from "@/lib/validation";

describe("phoneField", () => {
  it("accepts Indian mobiles in common formats and normalises them", () => {
    for (const v of ["9876543210", "+91 98765 43210", "09876543210", "91-98765-43210", "(987) 654-3210"])
      expect(phoneField.parse(v)).toBe("+919876543210");
  });
  it("rejects landlines, short numbers and other countries", () => {
    for (const v of ["2860 0000", "12345", "5876543210", "+1 415 555 0100"]) expect(phoneField.safeParse(v).success).toBe(false);
  });
});

describe("emailField", () => {
  it("lower-cases and trims", () => {
    expect(emailField.parse("  Asha.Rao@Example.COM ")).toBe("asha.rao@example.com");
  });
  it("rejects junk", () => {
    expect(emailField.safeParse("not-an-email").success).toBe(false);
  });
});

describe("consentField", () => {
  it("requires the box to be ticked", () => {
    expect(consentField.parse("on")).toBe(true);
    expect(consentField.safeParse(undefined).success).toBe(false);
    expect(consentField.safeParse("off").success).toBe(false);
  });
});

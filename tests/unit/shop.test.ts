import { describe, expect, it } from "vitest";
import { classify, split, type ProductForPricing } from "@/lib/shop/pricing";
import { deliveryQuote, shippingSchema } from "@/lib/shop/shipping";

const p = (over: Partial<ProductForPricing>): ProductForPricing => ({
  id: over.slug ?? "x",
  slug: "x",
  sku: "SKU",
  partNumber: "PN",
  name: "Part",
  pricePaise: 100_00,
  stock: 5,
  leadTimeDays: null,
  preorder: "NONE",
  active: true,
  ...over,
});

describe("pricing", () => {
  it("classifies lines by stock and pre-order mode", () => {
    const { priced, problems } = classify([
      { product: p({ slug: "in", stock: 3 }), qty: 2 },
      { product: p({ slug: "pn", stock: 0, preorder: "PAY_NOW", leadTimeDays: 14 }), qty: 1 },
      { product: p({ slug: "oc", stock: 0, preorder: "PAY_ON_CONFIRM", leadTimeDays: 21 }), qty: 1 },
      { product: p({ slug: "gone", stock: 0 }), qty: 1 },
      { product: p({ slug: "few", stock: 1 }), qty: 3 },
      { product: p({ slug: "off", active: false }), qty: 1 },
    ]);
    expect(priced.map((l) => [l.product.slug, l.mode])).toEqual([["in", "stock"], ["pn", "pay-now"], ["oc", "on-confirm"]]);
    expect(problems.map((x) => [x.reason, x.available])).toEqual([["out-of-stock", 0], ["only-n-left", 1], ["unavailable", 0]]);
  });

  it("splits into a paid-now order and a pay-on-confirmation order", () => {
    const { priced } = classify([
      { product: p({ slug: "in", pricePaise: 350_00 }), qty: 2 },
      { product: p({ slug: "pn", stock: 0, preorder: "PAY_NOW", leadTimeDays: 14, pricePaise: 220_00 }), qty: 1 },
      { product: p({ slug: "oc", stock: 0, preorder: "PAY_ON_CONFIRM", leadTimeDays: 21, pricePaise: 540_00 }), qty: 1 },
    ]);
    const s = split(priced);
    expect(s.payNowSubtotal).toBe(920_00);
    expect(s.onConfirmSubtotal).toBe(540_00);
    expect(s.payNowLeadDays).toBe(14);
    expect(s.onConfirmLeadDays).toBe(21);
  });

  it("clamps silly quantities", () => {
    expect(classify([{ product: p({ stock: 100 }), qty: 999 }]).priced[0].qty).toBe(20);
    expect(classify([{ product: p({}), qty: -3 }]).priced[0].qty).toBe(1);
  });
});

describe("delivery quote", () => {
  const rules = shippingSchema.parse({
    pickup: { enabled: true, label: "Pickup", note: "Free" },
    dispatchDays: 2,
    zones: [
      { name: "BLR", pincodePrefixes: ["560"], days: [1, 3], feePaise: 9900 },
      { name: "KA", pincodePrefixes: ["56", "57"], days: [2, 5], feePaise: 14900 },
      { name: "IN", pincodePrefixes: [""], days: [4, 8], feePaise: 24900 },
    ],
    notServiceablePrefixes: ["744"],
  });
  it("uses the longest matching pincode prefix", () => {
    expect(deliveryQuote("560059", 0, rules)).toMatchObject({ zone: "BLR", feePaise: 9900, label: "3–5 working days" });
    expect(deliveryQuote("570001", 0, rules)?.zone).toBe("KA");
    expect(deliveryQuote("110001", 0, rules)?.zone).toBe("IN");
  });
  it("adds pre-order lead time and rejects bad or unserviceable pincodes", () => {
    expect(deliveryQuote("560059", 14, rules)?.label).toBe("17–19 working days");
    expect(deliveryQuote("744101", 0, rules)).toBeNull();
    expect(deliveryQuote("056005", 0, rules)).toBeNull();
    expect(deliveryQuote("5600", 0, rules)).toBeNull();
  });
});

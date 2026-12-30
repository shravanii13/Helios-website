/**
 * Order pricing (pure). The server recomputes everything from the catalogue at
 * checkout; nothing the browser sends about prices or stock is trusted.
 *
 * Each cart line becomes one of:
 *  - "stock"      : enough stock now → taken off stock, paid now
 *  - "pay-now"    : pre-order, paid now (PreorderMode.PAY_NOW)
 *  - "on-confirm" : pre-order, paid once the team confirms (PAY_ON_CONFIRM)
 * Lines that can't be bought (inactive, or out of stock with no pre-order) are errors.
 * "stock" and "pay-now" lines form one order paid by Razorpay; "on-confirm" lines
 * form a separate parts order with no payment yet.
 */
export type ProductForPricing = {
  id: string;
  slug: string;
  sku: string;
  partNumber: string;
  name: string;
  /** null = TBC: listed, but can't be bought. */
  pricePaise: number | null;
  stock: number;
  leadTimeDays: number | null;
  preorder: "NONE" | "PAY_NOW" | "PAY_ON_CONFIRM";
  active: boolean;
};
export type Line<P extends ProductForPricing = ProductForPricing> = { product: P; qty: number };
export type PricedLine<P extends ProductForPricing = ProductForPricing> = Line<P & { pricePaise: number }> & { mode: "stock" | "pay-now" | "on-confirm"; linePaise: number };
export type LineProblem = { productId: string; name: string; reason: "unavailable" | "out-of-stock" | "only-n-left"; available: number };

export const MAX_QTY = 20;

export function classify<P extends ProductForPricing>(lines: Line<P>[]): { priced: PricedLine<P>[]; problems: LineProblem[] } {
  const priced: PricedLine<P>[] = [];
  const problems: LineProblem[] = [];
  for (const { product, qty } of lines) {
    const q = Math.min(Math.max(1, Math.floor(qty)), MAX_QTY);
    const p = product as P & { pricePaise: number };
    if (!p.active || product.pricePaise === null) {
      problems.push({ productId: p.id, name: p.name, reason: "unavailable", available: 0 });
      continue;
    }
    if (p.stock >= q) priced.push({ product: p, qty: q, mode: "stock", linePaise: p.pricePaise * q });
    else if (p.preorder === "PAY_NOW") priced.push({ product: p, qty: q, mode: "pay-now", linePaise: p.pricePaise * q });
    else if (p.preorder === "PAY_ON_CONFIRM") priced.push({ product: p, qty: q, mode: "on-confirm", linePaise: p.pricePaise * q });
    else problems.push({ productId: p.id, name: p.name, reason: p.stock > 0 ? "only-n-left" : "out-of-stock", available: p.stock });
  }
  return { priced, problems };
}

export function split<P extends ProductForPricing>(priced: PricedLine<P>[]) {
  const payNow = priced.filter((l) => l.mode !== "on-confirm");
  const onConfirm = priced.filter((l) => l.mode === "on-confirm");
  const sum = (ls: PricedLine<P>[]) => ls.reduce((n, l) => n + l.linePaise, 0);
  const lead = (ls: PricedLine<P>[]) => Math.max(0, ...ls.filter((l) => l.mode !== "stock").map((l) => l.product.leadTimeDays ?? 0));
  return { payNow, onConfirm, payNowSubtotal: sum(payNow), onConfirmSubtotal: sum(onConfirm), payNowLeadDays: lead(payNow), onConfirmLeadDays: lead(onConfirm) };
}

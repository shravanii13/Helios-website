import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OutOfStockError, releaseExpiredReservations, reserveStock } from "@/lib/shop/stock";
import type { Db } from "@/lib/prisma";
import { newClient } from "./helpers";

let db: Db;
const productIds: string[] = [];
const orderIds: string[] = [];

beforeAll(() => {
  db = newClient(2);
});
afterAll(async () => {
  await db.order.deleteMany({ where: { id: { in: orderIds } } });
  await db.product.deleteMany({ where: { id: { in: productIds } } });
  await db.$disconnect();
});

async function product(stock: number) {
  const k = randomUUID().slice(0, 8).toUpperCase();
  const p = await db.product.create({
    data: { sku: `T-${k}`, partNumber: `T-PN-${k}`, slug: `test-${k.toLowerCase()}`, name: `Test part ${k}`, description: "test", subsystem: "BRAKES", pricePaise: 1000, stock },
  });
  productIds.push(p.id);
  return p;
}
const stockOf = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id } })).stock;

/** One buyer = one connection, all trying at the same moment. */
async function race(buyers: number, lines: { productId: string; qty: number }[]) {
  const clients = Array.from({ length: buyers }, () => newClient(1));
  try {
    return await Promise.allSettled(clients.map((c) => c.$transaction((tx) => reserveStock(tx, lines))));
  } finally {
    await Promise.all(clients.map((c) => c.$disconnect()));
  }
}

describe("stock reservation under concurrency", () => {
  it("two buyers, one unit left: exactly one gets it and stock never goes negative", async () => {
    for (let round = 0; round < 5; round++) {
      const p = await product(1);
      const results = await race(2, [{ productId: p.id, qty: 1 }]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason).toBeInstanceOf(OutOfStockError);
      expect(await stockOf(p.id)).toBe(0);
    }
  });

  it("five buyers, three units: exactly three succeed", async () => {
    const p = await product(3);
    const results = await race(5, [{ productId: p.id, qty: 1 }]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(await stockOf(p.id)).toBe(0);
  });

  it("a multi-item order is all-or-nothing", async () => {
    const a = await product(1);
    const b = await product(0);
    await expect(db.$transaction((tx) => reserveStock(tx, [{ productId: a.id, qty: 1 }, { productId: b.id, qty: 1 }]))).rejects.toBeInstanceOf(OutOfStockError);
    expect(await stockOf(a.id)).toBe(1); // rolled back
  });

  it("an expired reservation is returned to stock exactly once, even if two sweeps run together", async () => {
    const p = await product(0); // the reserved unit is already taken off
    const o = await db.order.create({
      data: {
        number: `T-${randomUUID().slice(0, 8)}`,
        kind: "SHOP",
        status: "PENDING_PAYMENT",
        fulfilment: "PICKUP",
        name: "Test",
        email: "t@example.com",
        phone: "+919876543210",
        subtotalPaise: 1000,
        totalPaise: 1000,
        consentAt: new Date(),
        stockReservedUntil: new Date(Date.now() - 60_000),
        items: { create: [{ productId: p.id, sku: p.sku, partNumber: p.partNumber, name: p.name, unitPricePaise: 1000, qty: 1, preorder: false }] },
      },
    });
    orderIds.push(o.id);
    const a = newClient(1);
    const b = newClient(1);
    await Promise.all([releaseExpiredReservations(a), releaseExpiredReservations(b)]);
    await Promise.all([a.$disconnect(), b.$disconnect()]);
    expect(await stockOf(p.id)).toBe(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("CANCELLED");
  });
});

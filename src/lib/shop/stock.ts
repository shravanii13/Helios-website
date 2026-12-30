/**
 * Stock reservation that's safe against two buyers taking the last unit at once.
 *
 * Each line is one conditional UPDATE ("… SET stock = stock - qty WHERE stock >= qty").
 * Postgres locks the row, so concurrent buyers queue on it. The second one re-checks
 * the WHERE against the new value and matches nothing, so it gets "out of stock"
 * instead of a negative stock. Lines are taken in id order so two multi-item orders
 * can't deadlock. The caller's transaction makes a multi-line order all-or-nothing.
 */
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/prisma";

type Tx = Prisma.TransactionClient;
export type StockLine = { productId: string; qty: number };

export class OutOfStockError extends Error {
  constructor(public productId: string) {
    super(`Out of stock: ${productId}`);
  }
}

export async function reserveStock(tx: Tx, lines: StockLine[]) {
  for (const l of [...lines].sort((a, b) => a.productId.localeCompare(b.productId))) {
    const rows = await tx.$queryRaw<{ stock: number }[]>`
      UPDATE "Product" SET stock = stock - ${l.qty}, "updatedAt" = now()
      WHERE id = ${l.productId} AND active = true AND stock >= ${l.qty}
      RETURNING stock`;
    if (rows.length === 0) throw new OutOfStockError(l.productId);
  }
}

export async function restoreStock(tx: Tx, lines: StockLine[]) {
  for (const l of [...lines].sort((a, b) => a.productId.localeCompare(b.productId))) {
    await tx.$executeRaw`UPDATE "Product" SET stock = stock + ${l.qty}, "updatedAt" = now() WHERE id = ${l.productId}`;
  }
}

/**
 * Give back the stock of unpaid orders whose reservation ran out, and cancel them.
 * Each order is claimed with a conditional update, so this is safe to run from the
 * cron, the checkout and the order page at the same time.
 */
export async function releaseExpiredReservations(db: Db, now = new Date()) {
  const due = await db.order.findMany({
    where: { status: "PENDING_PAYMENT", stockReleasedAt: null, stockReservedUntil: { lt: now } },
    select: { id: true },
    take: 100,
  });
  let released = 0;
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id, status: "PENDING_PAYMENT", stockReleasedAt: null },
        data: { status: "CANCELLED", stockReleasedAt: now, cancelledAt: now },
      });
      if (claimed.count !== 1) return;
      const items = await tx.orderItem.findMany({ where: { orderId: id, preorder: false, productId: { not: null } }, select: { productId: true, qty: true } });
      await restoreStock(tx, items.map((i) => ({ productId: i.productId!, qty: i.qty })));
      await tx.orderEvent.create({ data: { orderId: id, status: "CANCELLED", note: "Payment wasn't completed in time; items returned to stock." } });
      released++;
    });
  }
  return released;
}

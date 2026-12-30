import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { releaseExpiredReservations } from "./stock";
import { SUBSYSTEMS, subsystemLabel, subsystemSlug } from "./categories";

export { subsystemLabel, subsystemSlug };

/**
 * Shop reads. Stock changes with every order, so these are NOT cached:
 * the shop always shows live stock.
 */
const productInclude = { fits: { include: { variant: { select: { slug: true, name: true } } } } } satisfies Prisma.ProductInclude;
export type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

/** Built-in categories, then any the team has added, in name order. */
export async function listSubsystems(): Promise<string[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  const used = await db.product.findMany({ where: { active: true }, select: { subsystem: true }, distinct: ["subsystem"] });
  const builtin: string[] = SUBSYSTEMS.map(([code]) => code);
  return [...builtin, ...used.map((r) => r.subsystem).filter((s) => !builtin.includes(s)).sort()];
}

export type ShopFilters = { q?: string; subsystem?: string; variant?: string; maxPaise?: number; inStock?: boolean };

/**
 * Stock is read live (never cached). Anything that shows stock first returns
 * expired unpaid holds to stock, so the last unit of a part never looks sold out
 * just because someone abandoned a checkout. Cheap when nothing has expired
 * (one indexed query).
 */
export async function findProducts(f: ShopFilters) {
  await connection(); // per request: stock is never prerendered
  await releaseExpiredReservations(db);
  const q = f.q?.trim();
  return db.product.findMany({
    where: {
      active: true,
      ...(f.subsystem ? { subsystem: f.subsystem } : {}),
      ...(f.variant ? { fits: { some: { variant: { slug: f.variant } } } } : {}),
      ...(f.maxPaise ? { pricePaise: { lte: f.maxPaise } } : {}),
      ...(f.inStock ? { stock: { gt: 0 } } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { partNumber: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }] } : {}),
    },
    include: productInclude,
    orderBy: [{ subsystem: "asc" }, { name: "asc" }],
  });
}

export async function productBySlug(slug: string) {
  await connection();
  await releaseExpiredReservations(db);
  return db.product.findFirst({ where: { slug, active: true }, include: productInclude });
}

/**
 * Everything about a part that only changes when staff edit it, so the page can be
 * prerendered. Never show stock from this: use productBySlug.
 */
export async function productDetail(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db.product.findFirst({ where: { slug, active: true }, include: productInclude });
}

/** Name and description for page metadata: cached, and no stock involved. */
export async function productMeta(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db.product.findFirst({ where: { slug, active: true }, select: { name: true, partNumber: true, description: true } });
}

export async function relatedProducts(p: { id: string; subsystem: string }) {
  return db.product.findMany({ where: { active: true, subsystem: p.subsystem, id: { not: p.id } }, include: productInclude, take: 4, orderBy: { name: "asc" } });
}

export type StockStatus = { kind: "in-stock" | "low" | "preorder-now" | "preorder-confirm" | "out"; label: string };

export function stockStatus(p: { stock: number; preorder: string; leadTimeDays: number | null }): StockStatus {
  const lead = p.leadTimeDays ? ` · ships in about ${p.leadTimeDays} days` : "";
  if (p.stock > 3) return { kind: "in-stock", label: "In stock" };
  if (p.stock > 0) return { kind: "low", label: `Only ${p.stock} left` };
  if (p.preorder === "PAY_NOW") return { kind: "preorder-now", label: `Pre-order, pay now${lead}` };
  if (p.preorder === "PAY_ON_CONFIRM") return { kind: "preorder-confirm", label: `Pre-order, pay when confirmed${lead}` };
  return { kind: "out", label: "Out of stock" };
}

export async function productSlugs() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  const rows = await db.product.findMany({ where: { active: true }, select: { slug: true }, orderBy: { slug: "asc" } });
  return rows.map((r) => r.slug);
}

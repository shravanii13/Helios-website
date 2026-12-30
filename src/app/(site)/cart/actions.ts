"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { cartId, ensureCart } from "@/lib/shop/cart";
import { MAX_QTY } from "@/lib/shop/pricing";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";

export type CartResult = { ok: true; count: number } | { ok: false; error: string };

const qty = z.coerce.number().int().min(1).max(MAX_QTY);

async function count(cart: string) {
  const r = await db.cartItem.aggregate({ where: { cartId: cart }, _sum: { qty: true } });
  return r._sum.qty ?? 0;
}

export async function addToCart(productId: string, quantity: number): Promise<CartResult> {
  const q = qty.safeParse(quantity);
  if (!q.success || !z.string().min(1).max(40).safeParse(productId).success) return { ok: false, error: "Choose a quantity between 1 and 20." };
  const rl = await rateLimit(`cart:${await clientIpHash()}`, { limit: 120, windowSeconds: 600 });
  if (!rl.ok) return { ok: false, error: "Too many changes. Please wait a moment." };
  const p = await db.product.findFirst({ where: { id: productId, active: true }, select: { id: true, stock: true, preorder: true, pricePaise: true } });
  if (!p) return { ok: false, error: "That part isn't available." };
  if (p.pricePaise === null) return { ok: false, error: "That part has no price yet. Ask us for a quote." };
  if (p.stock === 0 && p.preorder === "NONE") return { ok: false, error: "That part is out of stock." };
  const cart = await ensureCart();
  const existing = await db.cartItem.findUnique({ where: { cartId_productId: { cartId: cart, productId } } });
  const next = Math.min(MAX_QTY, (existing?.qty ?? 0) + q.data);
  await db.cartItem.upsert({
    where: { cartId_productId: { cartId: cart, productId } },
    create: { cartId: cart, productId, qty: next, preorder: p.stock < next },
    update: { qty: next, preorder: p.stock < next },
  });
  refresh();
  return { ok: true, count: await count(cart) };
}

/** Set a line's quantity (0 removes it). Only lines in this browser's cart can be touched. */
export async function setCartQty(itemId: string, quantity: number): Promise<CartResult> {
  const cart = await cartId();
  if (!cart) return { ok: false, error: "Your cart has expired." };
  const n = z.coerce.number().int().min(0).max(MAX_QTY).safeParse(quantity);
  if (!n.success) return { ok: false, error: "Choose a quantity between 1 and 20." };
  if (n.data === 0) await db.cartItem.deleteMany({ where: { id: itemId, cartId: cart } });
  else await db.cartItem.updateMany({ where: { id: itemId, cartId: cart }, data: { qty: n.data } });
  refresh();
  return { ok: true, count: await count(cart) };
}

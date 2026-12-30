import "server-only";
import { cookies } from "next/headers";
import { db } from "@/lib/db";

/**
 * Guest-friendly cart (PROMPT.md §4.7): the cart id lives in an httpOnly cookie,
 * so it persists for guests and signed-in users alike, per browser (DECISIONS #86).
 * Prices and stock shown in the cart are always read fresh from the catalogue.
 */
export const CART_COOKIE = "thr_cart";

export async function cartId() {
  return (await cookies()).get(CART_COOKIE)?.value ?? null;
}

export async function getCart() {
  const id = await cartId();
  if (!id) return null;
  return db.cart.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { id: "asc" },
        include: { product: { select: { id: true, slug: true, sku: true, partNumber: true, name: true, pricePaise: true, gstIncluded: true, stock: true, leadTimeDays: true, preorder: true, active: true, subsystem: true } } },
      },
    },
  });
}

export async function cartCount() {
  const id = await cartId();
  if (!id) return 0;
  const r = await db.cartItem.aggregate({ where: { cartId: id }, _sum: { qty: true } });
  return r._sum.qty ?? 0;
}

/** The cart for this browser, created on first use. */
export async function ensureCart() {
  const jar = await cookies();
  const existing = jar.get(CART_COOKIE)?.value;
  if (existing && (await db.cart.findUnique({ where: { id: existing }, select: { id: true } }))) return existing;
  const cart = await db.cart.create({ data: {} });
  jar.set(CART_COOKIE, cart.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return cart.id;
}

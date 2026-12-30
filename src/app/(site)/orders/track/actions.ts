"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { orderPath } from "@/lib/shop/orders";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { emailField, phoneField } from "@/lib/validation";

const NOT_FOUND = "We couldn't find an order with those details. Check the order number and the email or phone you used.";

/** Order number + the email or phone used → link to the order page. Same message for every miss (no probing). */
export async function trackOrder(input: { number: string; contact: string }): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const rl = await rateLimit(`track:${await clientIpHash()}`, { limit: 10, windowSeconds: 600 });
  if (!rl.ok) return { ok: false, error: "Too many attempts. Please wait a few minutes." };
  const number = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{6,24}$/).safeParse(input.number);
  if (!number.success) return { ok: false, error: "Enter your order number, e.g. THR-2612-ABC123." };
  const contact = input.contact.trim();
  const email = emailField.safeParse(contact);
  const phone = phoneField.safeParse(contact);
  if (!email.success && !phone.success) return { ok: false, error: "Enter the email address or mobile number you ordered with." };
  const o = await db.order.findUnique({ where: { number: number.data }, select: { id: true, email: true, phone: true, accessVersion: true } });
  const match = o && ((email.success && o.email === email.data) || (phone.success && o.phone === phone.data));
  return match ? { ok: true, path: orderPath(o!) } : { ok: false, error: NOT_FOUND };
}

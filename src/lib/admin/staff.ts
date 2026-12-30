import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";

/** Grant STAFF to an email. Used only by the ADMIN-only action; never by sign-up. */
export async function grantStaff(email: string, name: string) {
  const existing = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (existing?.role === "ADMIN") return { user: existing, changed: false };
  if (existing) return { user: await db.user.update({ where: { id: existing.id }, data: { role: "STAFF", name: name || existing.name } }), changed: existing.role !== "STAFF" };
  return { user: await db.user.create({ data: { id: randomUUID(), email, name, role: "STAFF", emailVerified: false } }), changed: true };
}

/** Back to CUSTOMER, and sign them out everywhere. ADMINs can't be removed here. */
export async function revokeStaff(userId: string) {
  const res = await db.user.updateMany({ where: { id: userId, role: "STAFF" }, data: { role: "CUSTOMER" } });
  if (res.count) await db.session.deleteMany({ where: { userId } });
  return res.count === 1;
}

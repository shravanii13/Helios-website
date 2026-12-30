import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { auth } from "./server";
import { isStaffRole, type Role } from "./roles";

export type CurrentUser = { id: string; email: string; name: string; role: Role };

/** The signed-in user, with the role read from the database (never from the cookie). */
export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  const s = await auth().api.getSession({ headers: await headers() });
  if (!s) return null;
  return db.user.findUnique({ where: { id: s.user.id }, select: { id: true, email: true, name: true, role: true } });
});

/** For customer pages: signed out goes to the sign-in page. */
export async function requireUser(next = "/account"): Promise<CurrentUser> {
  const u = await currentUser();
  if (!u) redirect(`/account/sign-in?next=${encodeURIComponent(next)}`);
  return u;
}

/**
 * The staff gate. Call it at the top of EVERY admin page, server action and
 * route handler: a layout check alone does not protect actions or re-renders.
 * Signed out → sign-in page. Signed in without the role → 404, so the admin
 * area doesn't advertise itself.
 */
export async function requireStaff(): Promise<CurrentUser> {
  const u = await requireUser("/admin");
  if (!isStaffRole(u.role)) notFound();
  return u;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const u = await requireStaff();
  if (u.role !== "ADMIN") notFound();
  return u;
}

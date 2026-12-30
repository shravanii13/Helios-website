import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { signInLink } from "@/lib/email/templates";

export async function sendSignInLink(email: string, url: string) {
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() }, select: { role: true } });
  const staff = user?.role === "ADMIN" || user?.role === "STAFF";
  await sendEmail({ template: "auth.sign-in", to: email, sensitive: true, ...signInLink(url, staff) });
}

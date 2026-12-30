"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { site } from "@data/site";
import { auth } from "@/lib/auth/server";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpHash } from "@/lib/request";
import { consentField, emailField, fieldErrors, honeypotField } from "@/lib/validation";

export type SignInState = { status: "idle" } | { status: "sent"; email: string } | { status: "error"; message: string; errors?: Record<string, string>; values?: { email: string } };

const schema = z.object({ email: emailField, consent: consentField, website: honeypotField, next: z.string().max(200).optional() });

/** Only our own account and admin pages can be a destination. */
const safeNext = (n: string | undefined) => (n && /^\/(account|admin)(\/[\w\-/]*)?$/.test(n) ? n : "/account");

/**
 * Email a sign-in link. The answer is the same whether or not the address has an
 * account, so it can't be used to find out who is a customer or staff.
 */
export async function requestSignInLink(_prev: SignInState, fd: FormData): Promise<SignInState> {
  const raw = Object.fromEntries(fd) as Record<string, string>;
  const values = { email: raw.email ?? "" };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    if (errors.website) return { status: "sent", email: values.email };
    return { status: "error", message: "Please check the highlighted fields.", errors, values };
  }
  const { email, next } = parsed.data;

  const perIp = await rateLimit(`signin-ip:${await clientIpHash()}`, { limit: 10, windowSeconds: 900 });
  const perEmail = await rateLimit(`signin-email:${email}`, { limit: 4, windowSeconds: 900 });
  if (!perIp.ok || !perEmail.ok) return { status: "error", message: "Too many sign-in requests. Please wait a few minutes and try again.", values };

  try {
    await auth().api.signInMagicLink({ body: { email, callbackURL: safeNext(next), errorCallbackURL: "/account/sign-in" }, headers: await headers() });
  } catch (e) {
    console.error("requestSignInLink failed", e);
    return { status: "error", message: `Something went wrong on our side. Please try again, or email ${site.email}.`, values };
  }
  return { status: "sent", email };
}

export async function signOut() {
  await auth().api.signOut({ headers: await headers() });
  redirect("/account/sign-in?signedOut=1");
}

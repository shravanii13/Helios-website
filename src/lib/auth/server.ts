import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { db } from "@/lib/db";
import { sendSignInLink } from "./email";

/**
 * Sign-in is by emailed link only: there are no passwords anywhere (DECISIONS #76).
 * A link creates a CUSTOMER account the first time. Staff and admin are roles that
 * only `npm run admin:create` or an existing ADMIN can grant; `role` is never
 * accepted from a request (input: false).
 */
export const MAGIC_LINK_MINUTES = 15;

function build() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET is missing or too short. See .env.example.");
  return betterAuth({
    secret,
    baseURL: process.env.BETTER_AUTH_URL || process.env.SITE_URL || "http://localhost:3000",
    database: prismaAdapter(db, { provider: "postgresql" }),
    user: { additionalFields: { role: { type: "string", defaultValue: "CUSTOMER", input: false } } },
    // Role is re-read from the database on every check, so no cookie cache.
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    plugins: [
      magicLink({
        expiresIn: MAGIC_LINK_MINUTES * 60,
        storeToken: "hashed",
        sendMagicLink: ({ email, url }) => sendSignInLink(email, url),
      }),
      nextCookies(), // must stay last
    ],
  });
}

const g = globalThis as unknown as { __thrAuth?: ReturnType<typeof build> };
/** Built on first use, so a build without BETTER_AUTH_SECRET still succeeds. */
export const auth = () => (g.__thrAuth ??= build());

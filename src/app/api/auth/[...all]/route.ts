import { connection } from "next/server";
import { auth } from "@/lib/auth/server";

/**
 * Only the emailed-link verification is reachable over HTTP. Requesting a link,
 * signing out and everything about users go through our own server actions
 * (validated, rate limited, audited), so the rest of Better Auth's HTTP API is
 * deliberately not exposed.
 */
export async function GET(request: Request) {
  await connection();
  if (new URL(request.url).pathname !== "/api/auth/magic-link/verify") return new Response("Not found", { status: 404 });
  return auth().handler(request);
}

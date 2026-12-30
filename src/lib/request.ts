import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { clientIp } from "./client-ip";

/**
 * The caller's IP, hashed. Raw IPs are never stored; the HMAC key is
 * LINK_SIGNING_SECRET so hashes can't be reversed with a rainbow table.
 */
export async function clientIpHash(): Promise<string> {
  const ip = clientIp(await headers());
  const key = process.env.LINK_SIGNING_SECRET || "dev-only-key";
  return createHmac("sha256", key).update(ip).digest("base64url").slice(0, 22);
}

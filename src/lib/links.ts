/**
 * Signed, expiring links (DECISIONS.md #14): manage-booking, warranty claim,
 * guest order view, quote acceptance and upload ownership.
 *
 * token = base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload))
 * payload = { i: record id, p: purpose, v: record version, e: expiry (unix s) }
 *
 * Bumping the record's version (e.g. Booking.manageVersion after a reschedule)
 * invalidates every link issued before.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type LinkPurpose = "booking" | "claim" | "order" | "quote" | "upload";
export type LinkPayload = { i: string; p: LinkPurpose; v: number; e: number };

function secret(): string {
  const s = process.env.LINK_SIGNING_SECRET;
  if (!s || s.length < 16) throw new Error("LINK_SIGNING_SECRET is missing or too short. See .env.example.");
  return s;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const mac = (data: string) => createHmac("sha256", secret()).update(data).digest();

export function signLink(id: string, purpose: LinkPurpose, version: number, expiresAt: Date): string {
  const payload = b64(JSON.stringify({ i: id, p: purpose, v: version, e: Math.floor(expiresAt.getTime() / 1000) } satisfies LinkPayload));
  return `${payload}.${b64(mac(payload))}`;
}

/** Returns the payload if the signature, purpose and expiry are valid. The caller still checks the version against the record. */
export function verifyLink(token: string | undefined | null, purpose: LinkPurpose, now = new Date()): LinkPayload | null {
  if (!token || token.length > 600) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = mac(payload);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as LinkPayload;
    if (p.p !== purpose || typeof p.i !== "string" || typeof p.v !== "number" || typeof p.e !== "number") return null;
    if (p.e * 1000 < now.getTime()) return null;
    return p;
  } catch {
    return null;
  }
}

export function siteUrl(path = ""): string {
  return `${(process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "")}${path}`;
}

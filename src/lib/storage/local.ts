/**
 * Local filesystem adapter (development only: Vercel has no persistent disk).
 * Files live under .uploads/. Signed URLs point at our own routes and carry an
 * HMAC, so they behave like the cloud adapters' URLs: private and expiring.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StorageAdapter } from "./types";

const ROOT = path.resolve(process.cwd(), ".uploads");

function keyPath(key: string) {
  if (!/^[a-z0-9/_.-]+$/i.test(key) || key.includes("..")) throw new Error("Invalid storage key");
  return path.join(ROOT, key);
}

function sign(parts: string[]) {
  const s = process.env.LINK_SIGNING_SECRET;
  if (!s) throw new Error("LINK_SIGNING_SECRET is missing. See .env.example.");
  return createHmac("sha256", s).update(parts.join("|")).digest("base64url");
}

/** Verify a local signed URL's query (used by /api/uploads/local and /api/files). */
export function verifyLocalSignature(parts: string[], sig: string | null, exp: string | null): boolean {
  if (!sig || !exp || Number(exp) * 1000 < Date.now()) return false;
  const a = Buffer.from(sign([...parts, exp]));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const localStorage: StorageAdapter = {
  name: "local",
  async putObject(key, body) {
    const p = keyPath(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body);
  },
  async getObject(key) {
    return readFile(keyPath(key));
  },
  async deleteObject(key) {
    await rm(keyPath(key), { force: true });
  },
  async signedUploadUrl(key, contentType, maxBytes, ttlSeconds) {
    keyPath(key);
    const exp = String(Math.floor(Date.now() / 1000) + ttlSeconds);
    const q = new URLSearchParams({ k: key, t: contentType, m: String(maxBytes), e: exp, s: sign(["put", key, contentType, String(maxBytes), exp]) });
    // Relative: the browser PUTs to whichever origin it loaded the page from.
    return { url: `/api/uploads/local?${q}`, method: "PUT", headers: { "Content-Type": contentType } };
  },
  async signedDownloadUrl(key, ttlSeconds, downloadName) {
    keyPath(key);
    const exp = String(Math.floor(Date.now() / 1000) + ttlSeconds);
    const q = new URLSearchParams({ k: key, e: exp, s: sign(["get", key, exp]), ...(downloadName ? { n: downloadName } : {}) });
    return `/api/files?${q}`;
  },
};

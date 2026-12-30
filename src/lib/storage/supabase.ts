/**
 * Supabase Storage adapter (private bucket), over the Storage REST API with the
 * service-role key. Written against the same interface; to be verified once the
 * team has keys (TODO.md). Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_BUCKET.
 */
import type { StorageAdapter } from "./types";

export function supabaseStorage(): StorageAdapter {
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_BUCKET || "thr-uploads";
  if (!base || !key) throw new Error("STORAGE_DRIVER=supabase needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  const auth = { Authorization: `Bearer ${key}`, apikey: key };
  const obj = (k: string) => `${base}/storage/v1/object/${bucket}/${k.split("/").map(encodeURIComponent).join("/")}`;

  async function check(res: Response, what: string) {
    if (!res.ok) throw new Error(`Supabase ${what} failed: ${res.status} ${await res.text().catch(() => "")}`.slice(0, 300));
    return res;
  }

  return {
    name: "supabase",
    async putObject(k, body, contentType) {
      await check(await fetch(obj(k), { method: "POST", headers: { ...auth, "Content-Type": contentType, "x-upsert": "true" }, body: new Uint8Array(body) }), "upload");
    },
    async getObject(k) {
      const res = await check(await fetch(obj(k), { headers: auth }), "download");
      return Buffer.from(await res.arrayBuffer());
    },
    async deleteObject(k) {
      await check(await fetch(`${base}/storage/v1/object/${bucket}`, { method: "DELETE", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [k] }) }), "delete");
    },
    async signedUploadUrl(k, contentType) {
      // Supabase signed upload URLs are valid for 2 hours; size is re-checked when we finalise.
      const res = await check(await fetch(`${base}/storage/v1/object/upload/sign/${bucket}/${k}`, { method: "POST", headers: auth }), "sign upload");
      const { url } = (await res.json()) as { url: string };
      return { url: `${base}/storage/v1${url}`, method: "PUT", headers: { "Content-Type": contentType, "x-upsert": "true" } };
    },
    async signedDownloadUrl(k, ttlSeconds, downloadName) {
      const res = await check(
        await fetch(`${base}/storage/v1/object/sign/${bucket}/${k}`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: ttlSeconds }) }),
        "sign download",
      );
      const { signedURL } = (await res.json()) as { signedURL: string };
      return `${base}/storage/v1${signedURL}${downloadName ? `&download=${encodeURIComponent(downloadName)}` : ""}`;
    },
  };
}

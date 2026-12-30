import "server-only";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import type { UploadPurpose } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { signLink, verifyLink } from "@/lib/links";
import { DOWNLOAD_TTL_SECONDS, storage } from "./index";

/**
 * Upload rules per purpose (PROMPT.md §7: type and size limits, EXIF stripped).
 * Types are checked from the file's first bytes, never from its name or the
 * browser's claimed type.
 */
type Kind = "jpeg" | "png" | "webp" | "pdf" | "mp4" | "mov" | "webm";
const IMAGE: Kind[] = ["jpeg", "png", "webp"];
const MB = 1024 * 1024;

export const UPLOAD_RULES: Record<UploadPurpose, { kinds: Kind[]; maxBytes: number; videoMaxBytes?: number; maxFiles: number; label: string }> = {
  SERVICE_PHOTO: { kinds: IMAGE, maxBytes: 15 * MB, maxFiles: 5, label: "JPG, PNG or WebP photos, up to 15 MB each" },
  INVOICE: { kinds: [...IMAGE, "pdf"], maxBytes: 10 * MB, maxFiles: 1, label: "PDF or photo of the invoice, up to 10 MB" },
  // Photos only (team decision, DECISIONS.md #53): videos keep metadata we can't strip yet.
  CLAIM_MEDIA: { kinds: IMAGE, maxBytes: 15 * MB, maxFiles: 6, label: "JPG, PNG or WebP photos, up to 15 MB each" },
  RFQ_DRAWING: { kinds: [...IMAGE, "pdf"], maxBytes: 20 * MB, maxFiles: 5, label: "PDF drawings or images, up to 20 MB each" },
};

const MIME: Record<Kind, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
export const ACCEPT: Record<UploadPurpose, string> = Object.fromEntries(
  Object.entries(UPLOAD_RULES).map(([p, r]) => [p, r.kinds.map((k) => MIME[k]).join(",")]),
) as Record<UploadPurpose, string>;

/** Identify a file from its magic bytes. */
export function sniff(b: Buffer): Kind | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (b.toString("latin1", 0, 5) === "%PDF-") return "pdf";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (b.toString("latin1", 4, 8) === "ftyp") {
    const brand = b.toString("latin1", 8, 12);
    if (brand === "qt  ") return "mov";
    if (/^(isom|iso2|mp41|mp42|avc1|M4V |MSNV|dash)/.test(brand)) return "mp4";
  }
  return null;
}

export function maxBytesFor(purpose: UploadPurpose, contentType: string) {
  const r = UPLOAD_RULES[purpose];
  return contentType.startsWith("video/") && r.videoMaxBytes ? r.videoMaxBytes : r.maxBytes;
}

/** Step 1: a staging key and a signed PUT URL for one file. */
export async function createUploadSlot(purpose: UploadPurpose, contentType: string, size: number) {
  const rules = UPLOAD_RULES[purpose];
  const allowed = rules.kinds.map((k) => MIME[k]);
  if (!allowed.includes(contentType)) return { ok: false as const, error: `That file type isn't accepted here. Use: ${rules.label}.` };
  const max = maxBytesFor(purpose, contentType);
  if (size <= 0 || size > max) return { ok: false as const, error: `That file is too big. Limit: ${Math.round(max / MB)} MB.` };
  const stagingKey = `staging/${randomUUID()}`;
  const put = await storage().signedUploadUrl(stagingKey, contentType, max, 10 * 60);
  return { ok: true as const, stagingKey, put, ticket: signLink(`${purpose}:${stagingKey}`, "upload", 0, new Date(Date.now() + 15 * 60_000)) };
}

/**
 * Step 2: validate what landed in staging, strip metadata from images, store it
 * under its final key, record the Upload row (unattached) and return a token the
 * form submits to prove the upload is theirs.
 */
export async function finalizeUpload(ticket: string, originalName: string) {
  const t = verifyLink(ticket, "upload");
  // v 0 = upload ticket (staging); v 1 = finished-upload token. Only tickets finalise.
  if (!t || t.v !== 0) return { ok: false as const, error: "This upload expired. Please choose the file again." };
  const [purpose, stagingKey] = t.i.split(/:(.+)/) as [UploadPurpose, string];
  const rules = UPLOAD_RULES[purpose];
  const store = storage();

  let raw: Buffer;
  try {
    raw = await store.getObject(stagingKey);
  } catch {
    return { ok: false as const, error: "We couldn't find the uploaded file. Please try again." };
  }
  try {
    const kind = sniff(raw);
    if (!kind || !rules.kinds.includes(kind)) return { ok: false as const, error: `That file type isn't accepted here. Use: ${rules.label}.` };
    if (raw.length > maxBytesFor(purpose, MIME[kind])) return { ok: false as const, error: "That file is too big." };

    let body = raw;
    let mime = MIME[kind];
    let ext: string = kind;
    if (IMAGE.includes(kind)) {
      // Re-encoding drops EXIF / GPS / XMP; rotate() first so orientation survives.
      body = await sharp(raw, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      mime = "image/webp";
      ext = "webp";
    }
    const key = `uploads/${purpose.toLowerCase()}/${randomUUID()}.${ext === "jpeg" ? "jpg" : ext}`;
    await store.putObject(key, body, mime);
    const row = await db.upload.create({
      data: { key, purpose, mime, size: body.length, sha256: createHash("sha256").update(body).digest("hex"), originalName: originalName.slice(0, 200) },
      select: { id: true },
    });
    return { ok: true as const, uploadId: row.id, token: signLink(row.id, "upload", 1, new Date(Date.now() + 2 * 3600_000)), mime, size: body.length };
  } finally {
    await store.deleteObject(stagingKey).catch(() => {});
  }
}

/**
 * Resolve form-submitted upload tokens to unattached Upload ids of the right
 * purpose (and at most maxFiles). Anything invalid is silently dropped.
 */
export async function claimUploads(tokens: string[], purpose: UploadPurpose): Promise<string[]> {
  const ids = tokens.map((t) => verifyLink(t, "upload")).filter((p): p is NonNullable<typeof p> => !!p && p.v === 1).map((p) => p.i);
  if (!ids.length) return [];
  const rows = await db.upload.findMany({
    where: { id: { in: ids }, purpose, bookingId: null, claimId: null, quoteId: null, invoiceFor: null },
    select: { id: true },
  });
  return rows.map((r) => r.id).slice(0, UPLOAD_RULES[purpose].maxFiles);
}

export async function downloadUrl(uploadId: string) {
  const u = await db.upload.findUnique({ where: { id: uploadId } });
  return u ? storage().signedDownloadUrl(u.key, DOWNLOAD_TTL_SECONDS(), u.originalName) : null;
}

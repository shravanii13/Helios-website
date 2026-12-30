import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { localStorage } from "@/lib/storage/local";
import { claimUploads, createUploadSlot, finalizeUpload, sniff } from "@/lib/storage/uploads";
import { db } from "@/lib/db";

beforeAll(() => {
  process.env.STORAGE_DRIVER = "local";
  process.env.LINK_SIGNING_SECRET ||= "db-test-secret-at-least-16-chars";
});
const created: string[] = [];
afterAll(async () => {
  for (const id of created) {
    const u = await db.upload.findUnique({ where: { id } });
    if (u) await localStorage.deleteObject(u.key);
  }
  await db.upload.deleteMany({ where: { id: { in: created } } });
});

const stagingKeyOf = (ticket: string) => JSON.parse(Buffer.from(ticket.split(".")[0], "base64url").toString()).i.split(/:(.+)/)[1];

describe("uploads (local adapter)", () => {
  it("identifies files by their bytes, not their name", async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
    expect(sniff(png)).toBe("png");
    expect(sniff(Buffer.from("%PDF-1.7 hello world"))).toBe("pdf");
    expect(sniff(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
  });

  it("refuses wrong types and oversize files before issuing an upload URL", async () => {
    expect((await createUploadSlot("SERVICE_PHOTO", "application/pdf", 1000)).ok).toBe(false);
    expect((await createUploadSlot("SERVICE_PHOTO", "image/jpeg", 16 * 1024 * 1024)).ok).toBe(false);
    expect((await createUploadSlot("CLAIM_MEDIA", "video/mp4", 1024 * 1024)).ok).toBe(false); // claims are photos-only
    expect((await createUploadSlot("CLAIM_MEDIA", "image/jpeg", 1024 * 1024)).ok).toBe(true);
  });

  it("finalising strips EXIF/GPS from photos, stores privately and records only metadata", async () => {
    const jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#F5D000" } })
      .jpeg()
      .withExif({ IFD0: { Make: "TestCam", Copyright: "serial-123" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 55/1 0/1" } })
      .toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeTruthy();

    const slot = await createUploadSlot("SERVICE_PHOTO", "image/jpeg", jpeg.length);
    if (!slot.ok) throw new Error(slot.error);
    await localStorage.putObject(stagingKeyOf(slot.ticket), jpeg, "image/jpeg"); // what the browser's PUT does
    const fin = await finalizeUpload(slot.ticket, "IMG_0001.JPG");
    if (!fin.ok) throw new Error(fin.error);
    created.push(fin.uploadId);

    const row = await db.upload.findUniqueOrThrow({ where: { id: fin.uploadId } });
    expect(row.mime).toBe("image/webp");
    const stored = await localStorage.getObject(row.key);
    const meta = await sharp(stored).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.format).toBe("webp");
    await expect(localStorage.getObject(stagingKeyOf(slot.ticket))).rejects.toThrow(); // staging copy removed

    // A ticket can't be reused, and a finished token attaches once per purpose.
    expect((await finalizeUpload(slot.ticket, "again.jpg")).ok).toBe(false);
    expect(await claimUploads([fin.token], "SERVICE_PHOTO")).toEqual([fin.uploadId]);
    expect(await claimUploads([fin.token], "INVOICE")).toEqual([]);
    expect(await claimUploads(["forged.token"], "SERVICE_PHOTO")).toEqual([]);
  });

  it("rejects a file whose bytes don't match an allowed type, even if the browser said image/jpeg", async () => {
    const slot = await createUploadSlot("SERVICE_PHOTO", "image/jpeg", 100);
    if (!slot.ok) throw new Error(slot.error);
    await localStorage.putObject(stagingKeyOf(slot.ticket), Buffer.from("<svg onload=alert(1)></svg>".padEnd(100)), "image/jpeg");
    const fin = await finalizeUpload(slot.ticket, "evil.jpg");
    expect(fin.ok).toBe(false);
  });
});

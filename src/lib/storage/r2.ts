/**
 * Cloudflare R2 adapter (private bucket) via the S3 API. Written against the
 * same interface; to be verified once the team has keys (TODO.md).
 * Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
 * The bucket needs a CORS rule allowing PUT from the site's origin.
 */
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { StorageAdapter } from "./types";

export function r2Storage(): StorageAdapter {
  const account = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const Bucket = process.env.R2_BUCKET || "thr-uploads";
  if (!account || !accessKeyId || !secretAccessKey) throw new Error("STORAGE_DRIVER=r2 needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY");
  const s3 = new S3Client({ region: "auto", endpoint: `https://${account}.r2.cloudflarestorage.com`, credentials: { accessKeyId, secretAccessKey } });

  return {
    name: "r2",
    async putObject(Key, body, ContentType) {
      await s3.send(new PutObjectCommand({ Bucket, Key, Body: body, ContentType }));
    },
    async getObject(Key) {
      const res = await s3.send(new GetObjectCommand({ Bucket, Key }));
      return Buffer.from(await res.Body!.transformToByteArray());
    },
    async deleteObject(Key) {
      await s3.send(new DeleteObjectCommand({ Bucket, Key }));
    },
    async signedUploadUrl(Key, ContentType, _maxBytes, ttlSeconds) {
      // Presigned PUTs can't cap the size; finalisation re-checks it and deletes oversize files.
      const url = await getSignedUrl(s3, new PutObjectCommand({ Bucket, Key, ContentType }), { expiresIn: ttlSeconds });
      return { url, method: "PUT", headers: { "Content-Type": ContentType } };
    },
    async signedDownloadUrl(Key, ttlSeconds, downloadName) {
      return getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket, Key, ...(downloadName ? { ResponseContentDisposition: `attachment; filename="${downloadName.replace(/"/g, "")}"` } : {}) }),
        { expiresIn: ttlSeconds },
      );
    },
  };
}

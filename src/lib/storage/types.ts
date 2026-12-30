/**
 * Private object storage (DECISIONS.md #16). Every adapter implements this, so
 * the rest of the app never knows which one is active (STORAGE_DRIVER).
 *
 * Upload flow (keeps big files off our serverless functions):
 *   1. server: signedUploadUrl(stagingKey) → browser PUTs the file straight to storage
 *   2. server: getObject(stagingKey) → validate + strip EXIF → putObject(finalKey) → deleteObject(stagingKey)
 *   3. later:  signedDownloadUrl(finalKey, ttl) for staff or the owner, valid for minutes
 */
export type SignedUpload = { url: string; method: "PUT"; headers: Record<string, string> };

export interface StorageAdapter {
  readonly name: "local" | "supabase" | "r2";
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getObject(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
  /** A short-lived URL the browser can PUT one file to (max size enforced where the backend supports it). */
  signedUploadUrl(key: string, contentType: string, maxBytes: number, ttlSeconds: number): Promise<SignedUpload>;
  /** A short-lived URL to read a private object. */
  signedDownloadUrl(key: string, ttlSeconds: number, downloadName?: string): Promise<string>;
}

import "server-only";
import { localStorage } from "./local";
import { r2Storage } from "./r2";
import { supabaseStorage } from "./supabase";
import type { StorageAdapter } from "./types";

let cached: StorageAdapter | null = null;

/** The configured adapter (STORAGE_DRIVER = local | supabase | r2). */
export function storage(): StorageAdapter {
  if (cached) return cached;
  const driver = process.env.STORAGE_DRIVER ?? "local";
  if (driver === "local" && process.env.VERCEL) throw new Error("STORAGE_DRIVER=local can't work on Vercel (no persistent disk). Use supabase or r2.");
  cached = driver === "supabase" ? supabaseStorage() : driver === "r2" ? r2Storage() : localStorage;
  return cached;
}

export const DOWNLOAD_TTL_SECONDS = () => Number(process.env.UPLOAD_URL_TTL_SECONDS ?? 300);
export type { StorageAdapter } from "./types";

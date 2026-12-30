import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/** Neon was connected on Vercel with the prefix "DATABASE_URL", which doubles the name there. */
const databaseUrl = () => process.env.DATABASE_URL || process.env.DATABASE_URL_DATABASE_URL;

/**
 * Factory used by the app (via db.ts) and by Node scripts (seed, tests).
 *
 * DATABASE_POOL_MAX caps connections per process. `next build` runs ~12 workers,
 * and the local `prisma dev` server only copes with a handful of connections, so
 * keep it at 1–2 locally. On Vercel + Neon, use the pooled URL and leave the default.
 */
export function createPrisma(connectionString = databaseUrl(), opts: { max?: number } = {}) {
  if (!connectionString) throw new Error("DATABASE_URL is not set. See .env.example.");
  const max = opts.max ?? Number(process.env.DATABASE_POOL_MAX ?? 5);
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max, idleTimeoutMillis: 10_000 }) });
}

export type Db = ReturnType<typeof createPrisma>;

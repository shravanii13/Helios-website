import "server-only";
import { createPrisma, type Db } from "./prisma";

// Reuse one client across hot reloads in development.
const g = globalThis as unknown as { __thrDb?: Db };
export const db: Db = g.__thrDb ?? createPrisma();
if (process.env.NODE_ENV !== "production") g.__thrDb = db;

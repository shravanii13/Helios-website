import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

// Next.js reads .env.local; make the Prisma CLI and seed script see the same values.
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Migrations need a direct connection; Neon on Vercel provides one beside the pooled URL.
    url: process.env.DATABASE_URL_UNPOOLED || env("DATABASE_URL"),
    // `prisma dev` serves its shadow database on a separate port. Only
    // `prisma migrate dev` uses it; production runs `prisma migrate deploy`.
    ...(process.env.SHADOW_DATABASE_URL ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL } : {}),
  },
});

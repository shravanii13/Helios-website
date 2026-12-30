import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });
// Tests open several clients at once to create real concurrency.
process.env.DATABASE_POOL_MAX = process.env.DATABASE_POOL_MAX_TESTS ?? "2";

import { defineConfig } from "vitest/config";
import path from "node:path";

const shared = {
  resolve: {
    tsconfigPaths: true,
    alias: {
      // `server-only` throws outside the React server runtime; it's a no-op in tests.
      "server-only": path.resolve(import.meta.dirname, "tests/unit/server-only-stub.ts"),
    },
  },
};

export default defineConfig({
  ...shared,
  test: {
    projects: [
      { ...shared, test: { name: "unit", environment: "node", include: ["tests/unit/**/*.test.ts"] } },
      {
        // Needs the local database (npm run db:up). Each test file creates its own
        // throwaway location/resources and deletes them afterwards.
        ...shared,
        test: {
          name: "db",
          environment: "node",
          include: ["tests/db/**/*.test.ts"],
          setupFiles: ["tests/db/setup.ts"],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});

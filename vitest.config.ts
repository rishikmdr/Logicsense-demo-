import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Domain tests. They run in memory. Set TEST_DATABASE_URL to run the same tests, and the races that need it, on Postgres. */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: { include: ["tests/domain/**/*.test.ts", "tests/ai/**/*.test.ts", "tests/data/**/*.test.ts", "tests/agents/**/*.test.ts"], globalSetup: ["tests/domain/database.ts"], setupFiles: ["tests/domain/setup.ts"], pool: "forks", maxWorkers: 4, testTimeout: 30_000, hookTimeout: 90_000 },
});

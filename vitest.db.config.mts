import { defineConfig } from "vitest/config";

// Security tests against the local Supabase stack (npx supabase start). Not part of `npm test`.
export default defineConfig({
  test: {
    environment: "node",
    include: ["supabase/tests/**/*.test.ts"],
    testTimeout: 30_000,
    fileParallelism: false,
  },
});

import { defineConfig, devices } from "@playwright/test";
import { localSupabase } from "./e2e/local-supabase";

// Runs the static export against the LOCAL Supabase stack (start it with `npx supabase start`).
// Game data still comes from valorant-api.com, so internet access is needed.
const sb = localSupabase();

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  fullyParallel: false,
  // One local Supabase stack serves every browser: keep parallel load realistic.
  workers: 2,
  reporter: "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://localhost:3100",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "npm run build && node scripts/serve.mjs out 3100",
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 300_000,
    // Real env vars beat .env.local, so the test build talks to the local stack only.
    env: {
      NEXT_PUBLIC_SUPABASE_URL: sb.url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: sb.publishableKey,
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    },
  },
});

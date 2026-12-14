import { execSync } from "node:child_process";

/** Connection details of the LOCAL Supabase stack (`npx supabase start`). Development keys only. */
export function localSupabase() {
  const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const env: Record<string, string> = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  return {
    url: env.API_URL,
    publishableKey: env.PUBLISHABLE_KEY || env.ANON_KEY,
    serviceKey: env.SECRET_KEY || env.SERVICE_ROLE_KEY,
  };
}

export const E2E_ADMIN = { username: "e2e-admin", password: "e2e-Admin-password-123!" };

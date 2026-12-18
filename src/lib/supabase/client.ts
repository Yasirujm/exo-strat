"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/**
 * Browser Supabase client. Uses only the publishable key: every permission is enforced by row level
 * security and security-definer functions in supabase/migrations. Never put the secret key here.
 */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  // Referenced literally so Next.js inlines them at build time.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase isn't configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  }
  client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: "exo-strat-auth",
    },
  });
  return client;
}

/** Turn database/auth errors into messages fit for the UI. */
export function friendlyError(error: unknown): string {
  const raw = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : String(error);
  const map: Record<string, string> = {
    invalid_code: "That team code isn't valid. Check it with your team admin.",
    too_many_attempts: "Too many wrong codes. Wait 15 minutes and try again.",
    invalid_display_name: "Display names must be 1–24 characters.",
    forbidden: "You don't have access to that.",
    strat_conflict: "Someone else saved this strat first.",
    not_found: "That doesn't exist any more.",
    folder_exists: "There's already a folder with that name.",
    invalid_folder_name: "Folder names must be 1–40 characters.",
    too_many_folders: "This team has reached the limit of 100 folders.",
    "Invalid login credentials": "Wrong username or password.",
    "Anonymous sign-ins are disabled": "Joining teams is turned off on this server (anonymous sign-ins are disabled).",
  };
  for (const [needle, message] of Object.entries(map)) if (raw.includes(needle)) return message;
  if (/fetch|network/i.test(raw)) return "Can't reach the server. Check your connection.";
  return raw || "Something went wrong.";
}

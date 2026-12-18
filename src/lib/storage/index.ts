"use client";

import { getSupabase } from "@/lib/supabase/client";
import { SupabaseRepository } from "./supabaseRepository";

let active: SupabaseRepository | null = null;

/** Opens a team workspace: all strat storage now goes to that team. */
export function setActiveTeam(teamId: string): SupabaseRepository {
  if (active?.teamId !== teamId) active = new SupabaseRepository(getSupabase(), teamId);
  return active;
}

export function repositoryFor(teamId: string): SupabaseRepository {
  return active?.teamId === teamId ? active : new SupabaseRepository(getSupabase(), teamId);
}

/** The open team's repository. Pages call setActiveTeam (via useTeamGuard) before anything uses this. */
export function getRepository(): SupabaseRepository {
  if (!active) throw new Error("No team workspace is open.");
  return active;
}

export { ConflictError, DeletedError, type StratFolder, type StratSummary } from "./supabaseRepository";

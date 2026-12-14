"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { create } from "zustand";
import { setActiveTeam } from "@/lib/storage";
import { isSuperAdmin, myTeams, teamName, touchMembership, type MyTeam } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/client";

const LAST_TEAM_KEY = "exo-strat:last-team";

interface WorkspaceState {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  isAdmin: boolean;
  teams: MyTeam[];
  refresh(): Promise<void>;
}

/** Who this device is: the teams it has joined and whether it's signed in as the super admin. */
export const useWorkspace = create<WorkspaceState>()((set) => ({
  status: "idle",
  error: null,
  isAdmin: false,
  teams: [],
  async refresh() {
    set({ status: "loading", error: null });
    try {
      const [teams, isAdmin] = await Promise.all([myTeams(), isSuperAdmin()]);
      set({ status: "ready", teams, isAdmin });
    } catch (e) {
      set({ status: "error", error: e instanceof Error ? e.message : String(e) });
    }
  },
}));

let authListener = false;
/** Keep workspace state in step with sign-in / sign-out / token refresh. */
export function useWorkspaceBootstrap() {
  const refresh = useWorkspace((s) => s.refresh);
  useEffect(() => {
    void refresh();
    if (authListener) return;
    authListener = true;
    getSupabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") void useWorkspace.getState().refresh();
    });
  }, [refresh]);
}

export function rememberLastTeam(teamId: string) {
  localStorage.setItem(LAST_TEAM_KEY, teamId);
}
export function lastTeam(): string | null {
  return localStorage.getItem(LAST_TEAM_KEY);
}
export function forgetLastTeam() {
  localStorage.removeItem(LAST_TEAM_KEY);
}

/**
 * Opens a team workspace for the page, or sends the visitor home if they aren't a member (or admin).
 * The real check is server-side: `teams` rows are only visible to members/admins.
 */
export function useTeamGuard(teamId: string | null): { ready: boolean; teamName: string } {
  const router = useRouter();
  const [state, setState] = useState<{ ready: boolean; teamName: string }>({ ready: false, teamName: "" });

  useEffect(() => {
    let cancelled = false;
    setState({ ready: false, teamName: "" });
    if (!teamId) {
      router.replace("/");
      return;
    }
    teamName(teamId)
      .then((name) => {
        if (cancelled) return;
        if (!name) {
          if (lastTeam() === teamId) forgetLastTeam();
          router.replace("/?denied=1");
          return;
        }
        setActiveTeam(teamId);
        rememberLastTeam(teamId);
        void touchMembership(teamId);
        setState({ ready: true, teamName: name });
      })
      .catch(() => !cancelled && router.replace("/?denied=1"));
    return () => {
      cancelled = true;
    };
  }, [teamId, router]);

  return state;
}

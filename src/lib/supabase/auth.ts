"use client";

import { getSupabase } from "./client";

/** Admin accounts can be created with a plain username: it's stored as <username>@exo-strat.invalid. */
export const ADMIN_EMAIL_DOMAIN = "exo-strat.invalid";

export function adminLoginEmail(usernameOrEmail: string): string {
  const v = usernameOrEmail.trim().toLowerCase();
  return v.includes("@") ? v : `${v}@${ADMIN_EMAIL_DOMAIN}`;
}

export interface MyTeam {
  teamId: string;
  teamName: string;
  displayName: string;
}

export async function currentUserId(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.id ?? null;
}

export async function isSuperAdmin(): Promise<boolean> {
  if (!(await currentUserId())) return false;
  const { data, error } = await getSupabase().rpc("is_super_admin");
  if (error) throw error;
  return data === true;
}

export async function signInAdmin(usernameOrEmail: string, password: string, captchaToken?: string) {
  const sb = getSupabase();
  const { error } = await sb.auth.signInWithPassword({
    email: adminLoginEmail(usernameOrEmail),
    password,
    options: captchaToken ? { captchaToken } : undefined,
  });
  if (error) throw error;
  if (!(await isSuperAdmin())) {
    await sb.auth.signOut();
    throw new Error("This account isn't an admin.");
  }
}

/** Joins a team with its code. Creates an anonymous device session first if there is none. */
export async function joinTeam(code: string, displayName: string, captchaToken?: string): Promise<MyTeam> {
  const sb = getSupabase();
  if (!(await currentUserId())) {
    const { error } = await sb.auth.signInAnonymously(captchaToken ? { options: { captchaToken } } : undefined);
    if (error) throw error;
  }
  const { data, error } = await sb.rpc("join_team", { p_code: code, p_display_name: displayName });
  if (error) throw error;
  const row = (data as { team_id: string; team_name: string }[])[0];
  // The server returns no row for a wrong code (so the failed attempt still counts).
  if (!row) throw new Error("invalid_code");
  return { teamId: row.team_id, teamName: row.team_name, displayName: displayName.trim() };
}

export async function myTeams(): Promise<MyTeam[]> {
  if (!(await currentUserId())) return [];
  const { data, error } = await getSupabase().rpc("my_teams");
  if (error) throw error;
  return (data as { team_id: string; team_name: string; display_name: string }[]).map((r) => ({
    teamId: r.team_id,
    teamName: r.team_name,
    displayName: r.display_name,
  }));
}

/** Name of a team the current session may open (member or admin), or null if it may not. */
export async function teamName(teamId: string): Promise<string | null> {
  if (!(await currentUserId())) return null;
  const { data, error } = await getSupabase().from("teams").select("name").eq("id", teamId).maybeSingle();
  if (error) throw error;
  return data?.name ?? null;
}

export async function renameMe(teamId: string, displayName: string) {
  const uid = await currentUserId();
  const { error } = await getSupabase()
    .from("team_members")
    .update({ display_name: displayName.trim() })
    .eq("team_id", teamId)
    .eq("user_id", uid!);
  if (error) throw error;
}

export async function leaveTeam(teamId: string) {
  const uid = await currentUserId();
  const { error } = await getSupabase().from("team_members").delete().eq("team_id", teamId).eq("user_id", uid!);
  if (error) throw error;
}

export async function touchMembership(teamId: string) {
  await getSupabase().rpc("touch_membership", { p_team: teamId });
}

export async function signOut() {
  await getSupabase().auth.signOut();
}

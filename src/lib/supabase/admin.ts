"use client";

import { TEAM_BUCKET } from "@/lib/storage/supabaseRepository";
import { getSupabase } from "./client";

export interface AdminTeam {
  id: string;
  name: string;
  createdAt: string;
  memberCount: number;
  stratCount: number;
}

export interface AdminMember {
  userId: string;
  displayName: string;
  joinedAt: string;
  lastSeenAt: string;
}

/** All of these are refused by the database unless the caller is in super_admins. */

export async function listTeams(): Promise<AdminTeam[]> {
  const { data, error } = await getSupabase().rpc("admin_list_teams");
  if (error) throw error;
  return (data as { id: string; name: string; created_at: string; member_count: number; strat_count: number }[]).map((t) => ({
    id: t.id,
    name: t.name,
    createdAt: t.created_at,
    memberCount: Number(t.member_count),
    stratCount: Number(t.strat_count),
  }));
}

/** Returns the team's join code. It is shown once: only its hash is stored. */
export async function createTeam(name: string): Promise<{ teamId: string; code: string }> {
  const { data, error } = await getSupabase().rpc("create_team", { p_name: name });
  if (error) throw error;
  const row = (data as { team_id: string; code: string }[])[0];
  return { teamId: row.team_id, code: row.code };
}

/** New code; every member who joined with the old one loses access. */
export async function rotateTeamCode(teamId: string): Promise<string> {
  const { data, error } = await getSupabase().rpc("rotate_team_code", { p_team: teamId });
  if (error) throw error;
  return data as string;
}

export async function listMembers(teamId: string): Promise<AdminMember[]> {
  const { data, error } = await getSupabase().rpc("admin_list_members", { p_team: teamId });
  if (error) throw error;
  return (data as { user_id: string; display_name: string; joined_at: string; last_seen_at: string }[]).map((m) => ({
    userId: m.user_id,
    displayName: m.display_name,
    joinedAt: m.joined_at,
    lastSeenAt: m.last_seen_at,
  }));
}

export async function removeMember(teamId: string, userId: string) {
  const { error } = await getSupabase().rpc("remove_member", { p_team: teamId, p_user: userId });
  if (error) throw error;
}

/** Deletes the team's files, then the team (its strats and memberships cascade). */
export async function deleteTeam(teamId: string) {
  const sb = getSupabase();
  for (const folder of ["thumbs", "images"]) {
    for (;;) {
      const { data } = await sb.storage.from(TEAM_BUCKET).list(`${teamId}/${folder}`, { limit: 100 });
      if (!data?.length) break;
      await sb.storage.from(TEAM_BUCKET).remove(data.map((f) => `${teamId}/${folder}/${f.name}`));
      if (data.length < 100) break;
    }
  }
  const { error } = await sb.rpc("delete_team", { p_team: teamId });
  if (error) throw error;
}

export async function purgeStaleDevices(): Promise<number> {
  const { data, error } = await getSupabase().rpc("admin_purge_stale_devices");
  if (error) throw error;
  return data as number;
}

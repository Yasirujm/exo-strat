/**
 * Attack tests for the team-workspace security model, run against the LOCAL Supabase stack
 * (`npx supabase start`). Uses only the local stack's built-in development keys, read from
 * `supabase status`. Run with `npm run test:db`.
 */
import { execSync } from "node:child_process";
import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function localEnv(): Record<string, string> {
  const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const env: Record<string, string> = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const env = localEnv();
const URL = env.API_URL;
const PUBLISHABLE = env.PUBLISHABLE_KEY || env.ANON_KEY;
const SERVICE = env.SECRET_KEY || env.SERVICE_ROLE_KEY;

const newClient = (key = PUBLISHABLE) => createClient(URL, key, { auth: { persistSession: false, autoRefreshToken: false } });

const service = newClient(SERVICE);
const ADMIN_PASSWORD = "local-test-Admin-password-123!";

async function adminClient(): Promise<SupabaseClient> {
  const email = `admin-${crypto.randomUUID()}@exo-strat.invalid`;
  const { data, error } = await service.auth.admin.createUser({ email, password: ADMIN_PASSWORD, email_confirm: true });
  if (error) throw error;
  const { error: e2 } = await service.from("super_admins").insert({ user_id: data.user.id });
  if (e2) throw e2;
  const c = newClient();
  const { error: e3 } = await c.auth.signInWithPassword({ email, password: ADMIN_PASSWORD });
  if (e3) throw e3;
  return c;
}

async function anonymousClient(): Promise<SupabaseClient> {
  const c = newClient();
  const { error } = await c.auth.signInAnonymously();
  if (error) throw error;
  return c;
}

/** "invalid_code" when the server returned no team (wrong codes don't raise, see join_team). */
async function tryJoin(c: SupabaseClient, code: string, name: string): Promise<string> {
  const { data, error } = await c.rpc("join_team", { p_code: code, p_display_name: name });
  if (error) return error.message;
  return (data as unknown[]).length ? "ok" : "invalid_code";
}

async function memberOf(code: string, name: string) {
  const c = await anonymousClient();
  const result = await tryJoin(c, code, name);
  if (result !== "ok") throw new Error(result);
  return c;
}

// Unique per run so the suite can be re-run against the same local database.
const RUN = crypto.randomUUID().slice(0, 8);
const A1 = `a-${RUN}`;
const B1 = `b-${RUN}`;

const strat = (id: string, name = "Strat") => ({
  id,
  version: 1,
  name,
  mapUuid: "map",
  side: "attack",
  tags: ["exec"],
  notes: "",
  phases: [{ id: "p1", name: "Setup", notes: "", objects: [] }],
  createdAt: 1,
  updatedAt: 1,
});

let admin: SupabaseClient;
let teamA: { id: string; code: string };
let teamB: { id: string; code: string };
let alice: SupabaseClient; // member of A
let bob: SupabaseClient; // member of B

beforeAll(async () => {
  admin = await adminClient();
  const a = await admin.rpc("create_team", { p_name: "Team A" });
  const b = await admin.rpc("create_team", { p_name: "Team B" });
  if (a.error || b.error) throw a.error ?? b.error;
  teamA = { id: a.data[0].team_id, code: a.data[0].code };
  teamB = { id: b.data[0].team_id, code: b.data[0].code };
  alice = await memberOf(teamA.code, "Alice");
  bob = await memberOf(teamB.code, "Bob");
  const s = await alice.rpc("save_strat", { p_id: A1, p_team: teamA.id, p_data: strat(A1, "A secret plan"), p_expected_revision: null });
  if (s.error) throw s.error;
  const up = await alice.storage.from("team-files").upload(`${teamA.id}/thumbs/${A1}.webp`, new Blob(["x"], { type: "image/webp" }));
  if (up.error) throw up.error;
}, 60_000);

describe("sign-up", () => {
  it("refuses email/password sign-ups", async () => {
    const { data, error } = await newClient().auth.signUp({ email: `intruder-${crypto.randomUUID()}@example.com`, password: "Some-long-password-1!" });
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });
  it("allows anonymous team devices", async () => {
    const { error } = await newClient().auth.signInAnonymously();
    expect(error).toBeNull();
  });
});

describe("no session at all", () => {
  const nobody = newClient();
  it.each(["teams", "team_members", "strats", "super_admins", "join_attempts"])("cannot read %s", async (table) => {
    const { data, error } = await nobody.from(table).select("*");
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });
  it("cannot call any function", async () => {
    for (const [fn, args] of [
      ["join_team", { p_code: teamA.code, p_display_name: "x" }],
      ["my_teams", {}],
      ["create_team", { p_name: "x" }],
      ["admin_list_teams", {}],
    ] as const) {
      const { error } = await nobody.rpc(fn, args);
      expect(error, fn).not.toBeNull();
    }
  });
  it("cannot read team files", async () => {
    const { data } = await nobody.storage.from("team-files").download(`${teamA.id}/thumbs/${A1}.webp`);
    expect(data).toBeNull();
  });
});

describe("anonymous device that hasn't joined", () => {
  let stranger: SupabaseClient;
  beforeAll(async () => {
    stranger = await anonymousClient();
  });
  it("sees no teams, members or strats", async () => {
    for (const table of ["teams", "team_members", "strats"]) {
      const { data } = await stranger.from(table).select("*");
      expect(data ?? [], table).toHaveLength(0);
    }
  });
  it("cannot list or download team files", async () => {
    const list = await stranger.storage.from("team-files").list(`${teamA.id}/thumbs`);
    expect(list.data ?? []).toHaveLength(0);
    const dl = await stranger.storage.from("team-files").download(`${teamA.id}/thumbs/${A1}.webp`);
    expect(dl.data).toBeNull();
  });
  it("cannot upload into a team folder", async () => {
    const { error } = await stranger.storage.from("team-files").upload(`${teamA.id}/images/evil`, new Blob(["x"], { type: "image/png" }));
    expect(error).not.toBeNull();
  });
  it("cannot write a strat into a team", async () => {
    const { error } = await stranger.rpc("save_strat", { p_id: "evil", p_team: teamA.id, p_data: strat("evil"), p_expected_revision: null });
    expect(error?.message).toContain("forbidden");
  });
  it("is rate-limited on wrong codes", async () => {
    const guesser = await anonymousClient();
    const messages: string[] = [];
    for (let i = 0; i < 6; i++) messages.push(await tryJoin(guesser, `EXO-AAAA-AAAA-AAAA-AAAA-AAA${i}`, "x"));
    expect(messages.slice(0, 5).every((m) => m.includes("invalid_code"))).toBe(true);
    expect(messages[5]).toContain("too_many_attempts");
    // Even the right code is refused while locked out.
    expect(await tryJoin(guesser, teamA.code, "x")).toContain("too_many_attempts");
  });
  it("cannot make itself admin or read secrets", async () => {
    const { data: me } = await stranger.auth.getUser();
    const ins = await stranger.from("super_admins").insert({ user_id: me.user!.id });
    expect(ins.error).not.toBeNull();
    const admins = await stranger.rpc("is_super_admin");
    expect(admins.data).toBe(false);
  });
});

describe("member of team A", () => {
  it("reads and writes team A strats", async () => {
    const { data } = await alice.from("strats").select("id, name, updated_by_name");
    expect(data).toEqual([{ id: A1, name: "A secret plan", updated_by_name: "Alice" }]);
    const rev = await alice.rpc("save_strat", { p_id: A1, p_team: teamA.id, p_data: strat(A1, "Edited"), p_expected_revision: 1 });
    expect(rev.data).toBe(2);
  });
  it("gets a conflict when saving over someone else's newer version", async () => {
    const { error } = await alice.rpc("save_strat", { p_id: A1, p_team: teamA.id, p_data: strat(A1), p_expected_revision: 1 });
    expect(error?.message).toContain("strat_conflict");
  });
  it("cannot see team B at all", async () => {
    await bob.rpc("save_strat", { p_id: B1, p_team: teamB.id, p_data: strat(B1), p_expected_revision: null });
    expect((await alice.from("strats").select("id").eq("team_id", teamB.id)).data).toHaveLength(0);
    expect((await alice.from("teams").select("id").eq("id", teamB.id)).data).toHaveLength(0);
    expect((await alice.from("team_members").select("user_id").eq("team_id", teamB.id)).data).toHaveLength(0);
  });
  it("cannot write, overwrite or delete team B strats", async () => {
    const w = await alice.rpc("save_strat", { p_id: "x1", p_team: teamB.id, p_data: strat("x1"), p_expected_revision: null });
    expect(w.error?.message).toContain("forbidden");
    // Same id as B's strat but posing as team A: must not touch B's row.
    const steal = await alice.rpc("save_strat", { p_id: B1, p_team: teamA.id, p_data: strat(B1, "hijack"), p_expected_revision: 1 });
    expect(steal.error).not.toBeNull();
    await alice.from("strats").delete().eq("id", B1);
    const still = await bob.from("strats").select("name").eq("id", B1).single();
    expect(still.data?.name).toBe("Strat");
  });
  it("cannot read or write team B files", async () => {
    await bob.storage.from("team-files").upload(`${teamB.id}/thumbs/${B1}.webp`, new Blob(["b"], { type: "image/webp" }));
    expect((await alice.storage.from("team-files").download(`${teamB.id}/thumbs/${B1}.webp`)).data).toBeNull();
    expect((await alice.storage.from("team-files").upload(`${teamB.id}/images/x`, new Blob(["x"], { type: "image/png" }))).error).not.toBeNull();
    expect((await alice.storage.from("team-files").list(`${teamB.id}/thumbs`)).data ?? []).toHaveLength(0);
  });
  it("cannot upload to paths outside the team layout", async () => {
    const r = await alice.storage.from("team-files").upload(`${teamA.id}/other/x`, new Blob(["x"], { type: "image/png" }));
    expect(r.error).not.toBeNull();
  });
  it("cannot read the stored code hash", async () => {
    const { error } = await alice.from("teams").select("code_hash");
    expect(error).not.toBeNull();
  });
  it("cannot call admin functions", async () => {
    for (const [fn, args] of [
      ["create_team", { p_name: "x" }],
      ["rotate_team_code", { p_team: teamA.id }],
      ["admin_list_teams", {}],
      ["admin_list_members", { p_team: teamA.id }],
      ["delete_team", { p_team: teamB.id }],
      ["admin_purge_stale_devices", {}],
    ] as const) {
      const { error } = await alice.rpc(fn, args);
      expect(error?.message, fn).toMatch(/forbidden|permission/);
    }
  });
  it("can rename itself but not other members", async () => {
    const mate = await memberOf(teamA.code, "Mate");
    const { data: mateUser } = await mate.auth.getUser();
    await alice.from("team_members").update({ display_name: "Hacked" }).eq("user_id", mateUser.user!.id);
    const row = await admin.rpc("admin_list_members", { p_team: teamA.id });
    expect((row.data as { display_name: string }[]).map((m) => m.display_name)).toContain("Mate");
    const { data: me } = await alice.auth.getUser();
    const ok = await alice.from("team_members").update({ display_name: "Alice R" }).eq("user_id", me.user!.id).select();
    expect(ok.data?.[0]?.display_name).toBe("Alice R");
  });
  it("cannot move itself into another team via update", async () => {
    const { data: me } = await alice.auth.getUser();
    const r = await alice.from("team_members").update({ team_id: teamB.id }).eq("user_id", me.user!.id);
    expect(r.error).not.toBeNull();
  });
  it("rejects oversized names and strats", async () => {
    const c = await anonymousClient();
    expect(await tryJoin(c, teamA.code, "x".repeat(25))).toContain("invalid_display_name");
    const huge = { ...strat("huge"), notes: "x".repeat(2_100_000) };
    const s = await alice.rpc("save_strat", { p_id: "huge", p_team: teamA.id, p_data: huge, p_expected_revision: null });
    expect(s.error).not.toBeNull();
  });
});

describe("library folders", () => {
  it("members create, rename and file strats into their own team's folders", async () => {
    const f = await alice.rpc("create_folder", { p_team: teamA.id, p_name: "  Retakes  " });
    expect(f.error).toBeNull();
    const { data: list } = await alice.from("strat_folders").select("id, name").eq("team_id", teamA.id);
    expect(list).toContainEqual({ id: f.data, name: "Retakes" });
    expect((await alice.rpc("create_folder", { p_team: teamA.id, p_name: "retakes" })).error?.message).toContain("folder_exists");
    expect((await alice.rpc("rename_folder", { p_team: teamA.id, p_folder: f.data, p_name: "Retakes v2" })).error).toBeNull();
    expect((await alice.rpc("set_strat_folder", { p_team: teamA.id, p_id: A1, p_folder: f.data })).error).toBeNull();
    expect((await alice.rpc("set_strat_archived", { p_team: teamA.id, p_id: A1, p_archived: true })).error).toBeNull();
    const row = await alice.from("strats").select("folder_id, archived").eq("id", A1).single();
    expect(row.data).toEqual({ folder_id: f.data, archived: true });
  });

  it("rejects bad folder names", async () => {
    for (const name of ["", "   ", "x".repeat(41), "bad\u0007name"]) {
      const r = await alice.rpc("create_folder", { p_team: teamA.id, p_name: name });
      expect(r.error?.message, JSON.stringify(name)).toContain("invalid_folder_name");
    }
  });

  it("deleting a folder keeps its strats (they go back to Unfiled)", async () => {
    const f = await alice.rpc("create_folder", { p_team: teamA.id, p_name: `Temp ${RUN}` });
    await alice.rpc("set_strat_folder", { p_team: teamA.id, p_id: A1, p_folder: f.data });
    expect((await alice.rpc("delete_folder", { p_team: teamA.id, p_folder: f.data })).error).toBeNull();
    const row = await alice.from("strats").select("id, folder_id").eq("id", A1).single();
    expect(row.data).toEqual({ id: A1, folder_id: null });
  });

  it("other teams cannot see, use, rename or delete a team's folders", async () => {
    const f = await alice.rpc("create_folder", { p_team: teamA.id, p_name: `Private ${RUN}` });
    expect((await bob.from("strat_folders").select("id").eq("team_id", teamA.id)).data).toHaveLength(0);
    expect((await bob.rpc("create_folder", { p_team: teamA.id, p_name: "x" })).error?.message).toContain("forbidden");
    expect((await bob.rpc("rename_folder", { p_team: teamA.id, p_folder: f.data, p_name: "pwned" })).error?.message).toContain("forbidden");
    expect((await bob.rpc("delete_folder", { p_team: teamA.id, p_folder: f.data })).error?.message).toContain("forbidden");
    // Posing as their own team with A's folder id or strat id changes nothing.
    await bob.rpc("rename_folder", { p_team: teamB.id, p_folder: f.data, p_name: "pwned" });
    await bob.rpc("delete_folder", { p_team: teamB.id, p_folder: f.data });
    expect((await bob.rpc("set_strat_folder", { p_team: teamB.id, p_id: B1, p_folder: f.data })).error?.message).toContain("not_found");
    expect((await bob.rpc("set_strat_archived", { p_team: teamA.id, p_id: A1, p_archived: false })).error?.message).toContain("forbidden");
    expect((await bob.rpc("set_strat_folder", { p_team: teamB.id, p_id: A1, p_folder: null })).error?.message).toContain("not_found");
    const still = await alice.from("strat_folders").select("name").eq("id", f.data).single();
    expect(still.data?.name).toBe(`Private ${RUN}`);
  });

  it("folders and filing cannot be written directly, only through the functions", async () => {
    expect((await alice.from("strat_folders").insert({ team_id: teamA.id, name: "direct" })).error).not.toBeNull();
    expect((await alice.from("strats").update({ archived: false }).eq("id", A1)).error).not.toBeNull();
  });

  it("devices without a team and no-session clients get nothing", async () => {
    const stranger = await anonymousClient();
    expect((await stranger.from("strat_folders").select("id")).data ?? []).toHaveLength(0);
    expect((await stranger.rpc("create_folder", { p_team: teamA.id, p_name: "x" })).error?.message).toContain("forbidden");
    const nobody = newClient();
    expect((await nobody.rpc("create_folder", { p_team: teamA.id, p_name: "x" })).error).not.toBeNull();
    expect((await nobody.from("strat_folders").select("id")).error).not.toBeNull();
  });
});

describe("super admin", () => {
  it("lists teams and members", async () => {
    const t = await admin.rpc("admin_list_teams");
    expect((t.data as { id: string }[]).map((x) => x.id)).toEqual(expect.arrayContaining([teamA.id, teamB.id]));
  });
  it("removing a member cuts their access immediately", async () => {
    const carol = await memberOf(teamA.code, "Carol");
    expect((await carol.from("strats").select("id")).data!.length).toBeGreaterThan(0);
    const { data: u } = await carol.auth.getUser();
    await admin.rpc("remove_member", { p_team: teamA.id, p_user: u.user!.id });
    expect((await carol.from("strats").select("id")).data).toHaveLength(0);
    expect((await carol.storage.from("team-files").download(`${teamA.id}/thumbs/${A1}.webp`)).data).toBeNull();
  });
  it("rotating the code locks everyone out and the old code stops working", async () => {
    const t = await admin.rpc("create_team", { p_name: "Rotate me" });
    const team = { id: t.data[0].team_id as string, code: t.data[0].code as string };
    const dave = await memberOf(team.code, "Dave");
    const newCode = (await admin.rpc("rotate_team_code", { p_team: team.id })).data as string;
    expect(newCode).not.toBe(team.code);
    expect((await dave.from("teams").select("id").eq("id", team.id)).data).toHaveLength(0);
    const again = await anonymousClient();
    expect(await tryJoin(again, team.code, "x")).toBe("invalid_code");
    expect(await tryJoin(again, newCode.toLowerCase().replace(/-/g, " "), "x")).toBe("ok");
  });
  it("can open any team's strats", async () => {
    expect((await admin.from("strats").select("id").eq("team_id", teamB.id)).data).toHaveLength(1);
  });
  it("codes look right and are never stored in plain text", async () => {
    expect(teamA.code).toMatch(/^EXO(-[A-HJ-NP-Z2-9]{4}){5}$/);
    const raw = await service.from("teams").select("code_hash").eq("id", teamA.id).single();
    expect(JSON.stringify(raw.data)).not.toContain(teamA.code.slice(4, 8));
  });
});

/**
 * Realtime (live collaboration) security tests against the LOCAL Supabase stack.
 * Private channels must only admit members of the team; the server must announce saves/deletes.
 */
import { execSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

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

const clients: SupabaseClient[] = [];
async function anon(): Promise<SupabaseClient> {
  const c = newClient();
  const { error } = await c.auth.signInAnonymously();
  if (error) throw error;
  clients.push(c);
  return c;
}
async function member(code: string, name: string) {
  const c = await anon();
  const { data, error } = await c.rpc("join_team", { p_code: code, p_display_name: name });
  if (error || !(data as unknown[]).length) throw error ?? new Error("join failed");
  return c;
}

/** Joins a channel and resolves with the final status ("SUBSCRIBED" or an error status). */
async function join(c: SupabaseClient, topic: string, opts: { private?: boolean; events?: string[] } = {}) {
  await c.realtime.setAuth();
  const received: { event: string; payload: Record<string, unknown> }[] = [];
  const ch: RealtimeChannel = c.channel(topic, { config: { private: opts.private ?? true, broadcast: { self: false } } });
  for (const event of opts.events ?? []) ch.on("broadcast", { event }, (m) => received.push({ event, payload: m.payload }));
  const status = await new Promise<string>((resolve) => {
    const t = setTimeout(() => resolve("TIMEOUT"), 10_000);
    ch.subscribe((s) => {
      if (s === "SUBSCRIBED" || s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
        clearTimeout(t);
        resolve(s);
      }
    });
  });
  return { ch, status, received };
}

const until = async (fn: () => boolean, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

const strat = (id: string) => ({
  id, version: 1, name: "Live", mapUuid: "m", side: "attack", tags: [], notes: "",
  phases: [{ id: "p1", name: "Setup", notes: "", objects: [] }], createdAt: 1, updatedAt: 1,
});

let teamA: { id: string; code: string };
let teamB: { id: string; code: string };
let alice: SupabaseClient;
let ann: SupabaseClient;
let bob: SupabaseClient;

beforeAll(async () => {
  const email = `rt-admin-${crypto.randomUUID()}@exo-strat.invalid`;
  const { data: u, error } = await service.auth.admin.createUser({ email, password: "rt-Admin-password-1!", email_confirm: true });
  if (error) throw error;
  await service.from("super_admins").insert({ user_id: u.user.id });
  const admin = newClient();
  await admin.auth.signInWithPassword({ email, password: "rt-Admin-password-1!" });
  const a = await admin.rpc("create_team", { p_name: "RT A" });
  const b = await admin.rpc("create_team", { p_name: "RT B" });
  teamA = { id: a.data[0].team_id, code: a.data[0].code };
  teamB = { id: b.data[0].team_id, code: b.data[0].code };
  alice = await member(teamA.code, "Alice");
  ann = await member(teamA.code, "Ann");
  bob = await member(teamB.code, "Bob");
}, 60_000);

afterAll(async () => {
  for (const c of clients) await c.removeAllChannels();
});

describe("private channel access", () => {
  it("a member can join their team, library and strat channels", async () => {
    expect((await join(alice, `team:${teamA.id}`)).status).toBe("SUBSCRIBED");
    expect((await join(alice, `lib:${teamA.id}`)).status).toBe("SUBSCRIBED");
    expect((await join(alice, `strat:${teamA.id}:s1`)).status).toBe("SUBSCRIBED");
  });
  it("a member of another team cannot join", async () => {
    const results = await Promise.all([`team:${teamA.id}`, `lib:${teamA.id}`, `strat:${teamA.id}:s1`].map((t) => join(bob, t)));
    results.forEach((r) => expect(r.status).not.toBe("SUBSCRIBED"));
  }, 45_000);
  it("a device that hasn't joined any team cannot join", async () => {
    const stranger = await anon();
    const results = await Promise.all([`team:${teamA.id}`, `lib:${teamA.id}`].map((t) => join(stranger, t)));
    results.forEach((r) => expect(r.status).not.toBe("SUBSCRIBED"));
  }, 45_000);
  it("no session cannot join a private channel", async () => {
    const nobody = newClient();
    clients.push(nobody);
    expect((await join(nobody, `team:${teamA.id}`)).status).not.toBe("SUBSCRIBED");
  });
  it("odd topic names are refused", async () => {
    const topics = ["team:not-a-uuid", "lib:nope", "anything", `team:${teamA.id}:extra`, `strat:${teamA.id}:bad id!`];
    const results = await Promise.all(topics.map((t) => join(alice, t)));
    results.forEach((r, i) => expect(r.status, topics[i]).not.toBe("SUBSCRIBED"));
  }, 45_000);
});

describe("live events", () => {
  it("saves reach library pages only; deletes also reach that strat's editors; outsiders hear nothing", async () => {
    const RT1 = `rt1-${crypto.randomUUID().slice(0, 8)}`;
    const listener = await join(ann, `lib:${teamA.id}`, { events: ["strat_saved", "strat_deleted"] });
    // Editors (team presence channel + their strat channel) must NOT be sent save notices.
    const teamTab = await join(ann, `team:${teamA.id}`, { events: ["strat_saved", "strat_deleted"] });
    const editorTab = await join(ann, `strat:${teamA.id}:${RT1}`, { events: ["strat_saved", "strat_deleted"] });
    const outsider = await anon();
    const spy = await join(outsider, `lib:${teamA.id}`, { private: false, events: ["strat_saved", "strat_deleted"] });
    expect(listener.status).toBe("SUBSCRIBED");

    const save = await alice.rpc("save_strat", { p_id: RT1, p_team: teamA.id, p_data: strat(RT1), p_expected_revision: null });
    expect(save.error).toBeNull();
    expect(await until(() => listener.received.some((m) => m.event === "strat_saved" && m.payload.id === RT1))).toBe(true);
    const saved = listener.received.find((m) => m.event === "strat_saved")!;
    expect(saved.payload).toMatchObject({ id: RT1, revision: 1, by: "Alice" });
    expect(Object.keys(saved.payload).sort()).toEqual(["by", "id", "revision"]); // no strat content

    // A second save, then the delete.
    await alice.rpc("save_strat", { p_id: RT1, p_team: teamA.id, p_data: strat(RT1), p_expected_revision: 1 });
    await alice.from("strats").delete().eq("id", RT1);
    expect(await until(() => listener.received.some((m) => m.event === "strat_deleted"))).toBe(true);
    expect(await until(() => editorTab.received.some((m) => m.event === "strat_deleted"))).toBe(true);
    expect(listener.received.filter((m) => m.event === "strat_saved")).toHaveLength(2);
    expect(teamTab.received).toEqual([]);
    expect(editorTab.received.map((m) => m.event)).toEqual(["strat_deleted"]);
    expect(spy.received).toEqual([]);
  });

  it("library summaries carry counts, so the library never downloads strat JSON", async () => {
    const RT2 = `rt2-${crypto.randomUUID().slice(0, 8)}`;
    const withObjects = {
      ...strat(RT2),
      phases: [
        { id: "p1", name: "A", notes: "", objects: [{ id: "o1" }, { id: "o2" }] },
        { id: "p2", name: "B", notes: "", objects: [{ id: "o3" }] },
      ],
    };
    await alice.rpc("save_strat", { p_id: RT2, p_team: teamA.id, p_data: withObjects, p_expected_revision: null });
    const { data } = await ann.from("strats").select("id, phase_count, object_count").eq("id", RT2).single();
    expect(data).toEqual({ id: RT2, phase_count: 2, object_count: 3 });
  });

  it("filing (folder / archive) is announced as strat_filed, not as a save, and folder edits as folders_changed", async () => {
    const RT3 = `rt3-${crypto.randomUUID().slice(0, 8)}`;
    await alice.rpc("save_strat", { p_id: RT3, p_team: teamA.id, p_data: strat(RT3), p_expected_revision: null });
    const events = ["strat_saved", "strat_filed", "folders_changed"];
    // A fresh teammate: a client re-using a topic it already joined would get the old channel back.
    const fay = await member(teamA.code, "Fay");
    const listener = await join(fay, `lib:${teamA.id}`, { events });
    const editorTab = await join(fay, `strat:${teamA.id}:${RT3}`, { events });
    const outsider = await join(await member(teamB.code, "Ben"), `lib:${teamB.id}`, { events });
    expect(listener.status).toBe("SUBSCRIBED");

    const folder = await alice.rpc("create_folder", { p_team: teamA.id, p_name: `RT ${RT3}` });
    expect(folder.error).toBeNull();
    expect(await until(() => listener.received.some((m) => m.event === "folders_changed"))).toBe(true);

    await alice.rpc("set_strat_folder", { p_team: teamA.id, p_id: RT3, p_folder: folder.data });
    await alice.rpc("set_strat_archived", { p_team: teamA.id, p_id: RT3, p_archived: true });
    expect(await until(() => listener.received.filter((m) => m.event === "strat_filed").length === 2)).toBe(true);
    const filed = listener.received.filter((m) => m.event === "strat_filed").map((m) => m.payload);
    expect(filed[0]).toEqual({ id: RT3, folder_id: folder.data, archived: false });
    expect(filed[1]).toEqual({ id: RT3, folder_id: folder.data, archived: true });

    // Deleting the folder un-files the strat (one more strat_filed) and tells libraries.
    await alice.rpc("delete_folder", { p_team: teamA.id, p_folder: folder.data });
    expect(await until(() => listener.received.filter((m) => m.event === "strat_filed").length === 3)).toBe(true);
    expect(listener.received.filter((m) => m.event === "strat_filed")[2].payload).toEqual({ id: RT3, folder_id: null, archived: true });

    // Filing is not an edit: same revision, no save notice; editors and other teams hear nothing.
    const { data } = await ann.from("strats").select("revision, folder_id, archived").eq("id", RT3).single();
    expect(data).toEqual({ revision: 1, folder_id: null, archived: true });
    expect(listener.received.filter((m) => m.event === "strat_saved")).toHaveLength(0);
    expect(editorTab.received).toEqual([]);
    expect(outsider.received).toEqual([]);
  });

  it("live patches reach teammates in the same strat", async () => {
    const recv = await join(ann, `strat:${teamA.id}:s2`, { events: ["patch"] });
    const send = await join(alice, `strat:${teamA.id}:s2`);
    expect(recv.status).toBe("SUBSCRIBED");
    await send.ch.send({ type: "broadcast", event: "patch", payload: { from: "x", patch: { meta: { name: "Hi" } } } });
    expect(await until(() => recv.received.length > 0)).toBe(true);
    expect(recv.received[0].payload).toMatchObject({ patch: { meta: { name: "Hi" } } });
  });

  it("a removed member is told to leave", async () => {
    const carl = await member(teamA.code, "Carl");
    const { data } = await carl.auth.getUser();
    const listener = await join(ann, `team:${teamA.id}`, { events: ["member_removed"] });
    await carl.from("team_members").delete().eq("team_id", teamA.id).eq("user_id", data.user!.id); // leave
    expect(await until(() => listener.received.some((m) => m.payload.user_id === data.user!.id))).toBe(true);
    // ...and can no longer join the channel.
    expect((await join(carl, `team:${teamA.id}`)).status).not.toBe("SUBSCRIBED");
  });
});

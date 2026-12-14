import { expect, test, type Page } from "@playwright/test";
import { adminCreatesTeam, countRealtimeEvents, joinTeam, objectCenter, phaseObjects, setTabHidden } from "./helpers";

const typesOf = async (page: Page) => (await phaseObjects(page)).map((o) => o.type).sort();

async function dragOnto(page: Page, testId: string, fx: number, fy: number) {
  const canvas = page.getByTestId("map-canvas");
  const box = (await canvas.boundingBox())!;
  await page.getByTestId(testId).dragTo(canvas, { targetPosition: { x: box.width * fx, y: box.height * fy } });
}

/** Strat list requests that download full strat JSON (the library must only fetch summaries). */
function watchFullListDownloads(page: Page) {
  const hits: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!u.pathname.endsWith("/rest/v1/strats") || r.method() !== "GET") return;
    const select = u.searchParams.get("select") ?? "";
    const byId = u.searchParams.has("id");
    if (!byId && select.split(",").includes("data")) hits.push(r.url());
  });
  return hits;
}

test("two players edit the same strat live during a call", async ({ browser }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const admin = await adminCreatesTeam(browser, `Live ${Date.now()}`, errors);
  const jett = await joinTeam(browser, admin.code, "Jett main", errors);
  const sova = await joinTeam(browser, admin.code, "Sova main", errors, { hiddenDisconnectMs: 1500 });

  // Count realtime traffic and full-JSON downloads on Sova's side (reload so the socket is watched).
  const sovaEvents = countRealtimeEvents(sova.page, ["strat_saved", "strat_deleted", "presence_diff", "sync_state"]);
  const sovaFullLists = watchFullListDownloads(sova.page);
  await sova.page.reload();

  // Both see each other online in the library.
  await expect(sova.page.getByTestId("online-now")).toContainText("Jett main");

  // Jett creates a strat: it appears in Sova's library without a reload, with "Jett main is in here".
  await jett.page.getByTestId("new-strat").first().click();
  await jett.page.getByLabel("Name").fill("Live exec");
  await jett.page.getByTestId("map-Bind").click();
  await jett.page.getByTestId("create-strat").click();
  await expect(jett.page).toHaveURL(/\/editor\//);
  await expect(sova.page.getByTestId("strat-card")).toHaveCount(1, { timeout: 15_000 });
  await expect(sova.page.getByTestId("card-editors")).toContainText("Jett main", { timeout: 15_000 });
  expect(sovaFullLists).toEqual([]); // library used summaries only

  // Sova opens it: both are live and see each other.
  await sova.page.getByTestId("strat-card").getByRole("link").first().click();
  await expect(sova.page).toHaveURL(/\/editor\//);
  for (const p of [jett.page, sova.page]) {
    await expect(p.getByTestId("live-status")).toHaveText("Live", { timeout: 15_000 });
    await expect(p.getByTestId("live-peer")).toHaveCount(1, { timeout: 15_000 });
  }
  const savedWhileEditing = sovaEvents.strat_saved;

  // Jett places an agent: Sova sees it appear.
  await jett.page.getByTestId("agent-Brimstone").click();
  await dragOnto(jett.page, "agent-Brimstone", 0.45, 0.6);
  await expect.poll(() => typesOf(sova.page), { timeout: 10_000 }).toEqual(["agent"]);

  // Sova moves it: Jett sees the new position.
  const agent = (await phaseObjects(sova.page))[0];
  await sova.page.getByTestId("tool-select").click();
  const c = await objectCenter(sova.page, agent.id);
  await sova.page.mouse.move(c.x, c.y);
  await sova.page.mouse.down();
  await sova.page.mouse.move(c.x + 100, c.y - 50, { steps: 6 });
  await sova.page.mouse.up();
  await expect.poll(async () => (await phaseObjects(jett.page))[0]?.x ?? 0, { timeout: 10_000 }).toBeGreaterThan(agent.x! + 0.02);

  // Both add something at the same time: both additions survive on both screens.
  await jett.page.getByTestId("agent-Brimstone").click();
  await Promise.all([dragOnto(jett.page, "ability-Sky Smoke", 0.3, 0.3), dragOnto(sova.page, "agent-Sova", 0.7, 0.7)]);
  for (const p of [jett.page, sova.page]) {
    await expect.poll(() => typesOf(p), { timeout: 10_000 }).toEqual(["ability", "agent", "agent"]);
  }

  // Sova's undo removes only Sova's own addition, on both screens.
  await sova.page.keyboard.press("Control+z");
  for (const p of [jett.page, sova.page]) {
    await expect.poll(() => typesOf(p), { timeout: 10_000 }).toEqual(["ability", "agent"]);
  }

  // Strat notes typed by Jett reach Sova as one update after the pause, not per keystroke.
  await jett.page.getByRole("tab", { name: "Notes" }).click();
  await jett.page.getByPlaceholder(/## Plan/).pressSequentially("Default then fake A", { delay: 20 });
  await expect.poll(() => sova.page.evaluate(() => (window as unknown as { __exo: { editor: { getState: () => { strat: { notes: string } } } } }).__exo.editor.getState().strat.notes), { timeout: 10_000 }).toBe(
    "Default then fake A",
  );

  // Sova switches away for a while: the tab leaves live editing, then catches up when it returns.
  await setTabHidden(sova.page, true);
  await expect(sova.page.getByTestId("live-status")).toHaveText("Offline", { timeout: 10_000 });
  await jett.page.getByRole("tab", { name: "Agents" }).click();
  await jett.page.getByTestId("agent-Sova").click();
  await dragOnto(jett.page, "ability-Recon Bolt", 0.6, 0.35);
  await expect.poll(() => typesOf(jett.page)).toEqual(["ability", "ability", "agent"]);
  await jett.page.waitForTimeout(1000);
  expect(await typesOf(sova.page)).toEqual(["ability", "agent"]); // nothing received while away
  await setTabHidden(sova.page, false);
  await expect(sova.page.getByTestId("live-status")).toHaveText("Live", { timeout: 15_000 });
  await expect.poll(() => typesOf(sova.page), { timeout: 15_000 }).toEqual(["ability", "ability", "agent"]);

  // The merged result is saved: a fresh load shows it.
  for (const p of [jett.page, sova.page]) await expect(p.getByTestId("save-status")).toHaveText("Saved", { timeout: 20_000 });
  await jett.page.reload();
  await expect(jett.page.getByTestId("live-status")).toHaveText("Live", { timeout: 15_000 });
  expect(await typesOf(jett.page)).toEqual(["ability", "ability", "agent"]);

  // Message budget: while editing, Sova's tab received no save notices at all.
  expect(sovaEvents.strat_saved).toBe(savedWhileEditing);

  // Sova is away again; Jett edits and then leaves the strat (saving on the way out). With nobody
  // left to ask, Sova catches up from the saved copy on return.
  await setTabHidden(sova.page, true);
  await expect(sova.page.getByTestId("live-status")).toHaveText("Offline", { timeout: 10_000 });
  await jett.page.getByRole("tab", { name: "Agents" }).click();
  await jett.page.getByTestId("agent-Jett").click();
  await dragOnto(jett.page, "agent-Jett", 0.55, 0.75);
  await expect.poll(() => typesOf(jett.page)).toEqual(["ability", "ability", "agent", "agent"]);
  const libraryUrl = jett.page.url().replace(/\/editor\/\?t=([^&]+).*/, "/team/?t=$1");
  await jett.page.getByRole("link", { name: /Library/ }).click();
  await expect(jett.page).toHaveURL(/\/team\//, { timeout: 20_000 });
  await jett.page.waitForTimeout(1500); // the exit save
  await setTabHidden(sova.page, false);
  await expect.poll(() => typesOf(sova.page), { timeout: 15_000 }).toEqual(["ability", "ability", "agent", "agent"]);

  // Jett deletes the strat from the library while Sova still has it open: Sova is told.
  await jett.page.goto(libraryUrl);
  await jett.page.getByRole("button", { name: "Strat options" }).click();
  await jett.page.getByRole("menuitem", { name: "Delete" }).click();
  await jett.page.getByRole("button", { name: "Delete" }).click();
  await expect(sova.page.getByTestId("save-status")).toHaveText("Deleted", { timeout: 15_000 });

  expect(errors).toEqual([]);
  await Promise.all([admin.ctx.close(), jett.ctx.close(), sova.ctx.close()]);
});

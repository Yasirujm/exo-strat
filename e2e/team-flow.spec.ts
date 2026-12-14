import { expect, test } from "@playwright/test";
import { joinTeam, objectCenter, phaseObjects, watchErrors } from "./helpers";
import { E2E_ADMIN } from "./local-supabase";

test("admin creates a team; players join with the code and share strats; removed players lose access", async ({ browser }) => {
  const errors: string[] = [];

  // ---- Admin creates a team ----
  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  watchErrors(admin, errors);
  await admin.goto("/admin/");
  await admin.getByLabel("Username or email").fill(E2E_ADMIN.username);
  await admin.getByLabel("Password").fill(E2E_ADMIN.password);
  await admin.getByRole("button", { name: "Sign in" }).click();
  const teamName = `E2E Team ${Date.now()}`;
  await admin.getByLabel("New team name").fill(teamName);
  await admin.getByTestId("create-team").click();
  const code = await admin.getByTestId("team-code").inputValue();
  expect(code).toMatch(/^EXO(-[A-Z2-9]{4}){5}$/);
  await admin.getByRole("button", { name: "I've saved it" }).click();

  // A wrong admin password is refused (fresh context).
  const badCtx = await browser.newContext();
  const bad = await badCtx.newPage();
  await bad.goto("/admin/");
  await bad.getByLabel("Username or email").fill(E2E_ADMIN.username);
  await bad.getByLabel("Password").fill("wrong-password-123456");
  await bad.getByRole("button", { name: "Sign in" }).click();
  await expect(bad.getByText("Wrong username or password.")).toBeVisible();
  await badCtx.close();

  // A wrong team code is refused.
  const strangerCtx = await browser.newContext();
  const stranger = await strangerCtx.newPage();
  await stranger.goto("/");
  await stranger.getByLabel("Team code").fill("EXO-AAAA-BBBB-CCCC-DDDD-EEEE");
  await stranger.getByLabel("Your name in the team").fill("Nope");
  await stranger.getByRole("button", { name: "Join team" }).click();
  await expect(stranger.getByText("That team code isn't valid")).toBeVisible();

  // ---- Player 1 joins and builds a strat ----
  const p1 = await joinTeam(browser, code, "Jett main", errors);
  const page = p1.page;
  await expect(page.getByRole("heading", { name: `${teamName} strats` })).toBeVisible();

  // Disclaimer is centred at the bottom; the team menu fits its items on one line each.
  const disclaimer = page.getByTestId("disclaimer");
  await expect(disclaimer).toHaveCSS("text-align", "center");
  const vp = page.viewportSize()!;
  const dBox = (await disclaimer.boundingBox())!;
  expect(Math.abs(dBox.x + dBox.width / 2 - vp.width / 2)).toBeLessThan(4);
  await page.getByTestId("team-menu").click();
  for (const item of ["Change my name", "Switch or join team"]) {
    const box = (await page.getByRole("menuitem", { name: item }).boundingBox())!;
    expect(box.height, item).toBeLessThan(40); // one line, not wrapped
  }
  await page.keyboard.press("Escape");
  await page.getByTestId("new-strat").first().click();
  await page.getByLabel("Name").fill("E2E Ascent A exec");
  await page.getByTestId("map-Ascent").click();
  await page.getByTestId("create-strat").click();
  await expect(page).toHaveURL(/\/editor\/\?t=.*&id=/);
  const editorUrl = page.url();

  const canvas = page.getByTestId("map-canvas");
  const box = (await canvas.boundingBox())!;
  const at = (fx: number, fy: number) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });
  const rel = (fx: number, fy: number) => ({ x: box.width * fx, y: box.height * fy });

  // Clicking an agent only shows its abilities; placing is drag and drop.
  await page.getByTestId("agent-Brimstone").click();
  await expect(page.getByTestId("ability-Sky Smoke")).toBeVisible();
  expect(await phaseObjects(page)).toHaveLength(0);
  await page.getByTestId("agent-Brimstone").dragTo(canvas, { targetPosition: rel(0.45, 0.55) });
  await page.getByTestId("ability-Sky Smoke").dragTo(canvas, { targetPosition: rel(0.55, 0.4) });

  // Arrow
  await page.getByTestId("tool-arrow").click();
  const a = at(0.4, 0.6);
  const b = at(0.6, 0.45);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();

  // Dragging the smoke with the arrow tool moves it instead of drawing.
  const smoke = (await phaseObjects(page)).find((o) => o.type === "ability")!;
  const sp = await objectCenter(page, smoke.id);
  await page.mouse.move(sp.x, sp.y);
  await page.mouse.down();
  await page.mouse.move(sp.x - 80, sp.y + 40, { steps: 8 });
  await page.mouse.up();
  expect((await phaseObjects(page)).find((o) => o.id === smoke.id)!.x!).toBeLessThan(smoke.x! - 0.02);
  expect((await phaseObjects(page)).filter((o) => o.type === "arrow")).toHaveLength(1);

  // Inline text
  await page.getByTestId("tool-text").click();
  const t = at(0.5, 0.75);
  await page.mouse.click(t.x, t.y);
  await expect(page.getByTestId("inline-text-editor")).toBeFocused();
  await page.keyboard.type("Wait for smoke");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inline-text-editor")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Agents" })).toHaveAttribute("aria-selected", "true");

  // Zoomed in, dragging empty map space moves the view without moving or selecting anything.
  await page.getByTestId("tool-select").click();
  await page.keyboard.press("=");
  await page.keyboard.press("=");
  const stagePos = () => page.evaluate(() => {
    const st = (window as unknown as { __exo: { canvas: () => { stage: { x: () => number; y: () => number } } } }).__exo.canvas().stage;
    return { x: st.x(), y: st.y() };
  });
  const before = await stagePos();
  const objsBefore = JSON.stringify(await phaseObjects(page));
  const empty = at(0.12, 0.5);
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(empty.x + 150, empty.y + 80, { steps: 8 });
  await page.mouse.up();
  const after = await stagePos();
  expect(after.x - before.x).toBeGreaterThan(100);
  expect(after.y - before.y).toBeGreaterThan(50);
  expect(JSON.stringify(await phaseObjects(page))).toBe(objsBefore);
  // Shift + drag still box-selects.
  await page.keyboard.press("f");
  const tl = at(0.12, 0.04); // clear of the floating tool rail
  const br = at(0.95, 0.95);
  await page.keyboard.down("Shift");
  await page.mouse.move(tl.x, tl.y);
  await page.mouse.down();
  await page.mouse.move(br.x, br.y, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  expect(await page.evaluate(() => (window as unknown as { __exo: { editor: { getState: () => { selectedIds: string[] } } } }).__exo.editor.getState().selectedIds.length)).toBeGreaterThan(2);
  await page.keyboard.press("Escape");

  // Phase 2 with the agent moved (with the pen tool active).
  await page.getByTestId("add-phase").click();
  await page.getByTestId("tool-pen").click();
  const agent = (await phaseObjects(page)).find((o) => o.type === "agent")!;
  const from = await objectCenter(page, agent.id);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 120, from.y - 60, { steps: 8 });
  await page.mouse.up();
  expect((await phaseObjects(page)).find((o) => o.id === agent.id)!.x!).toBeGreaterThan(agent.x! + 0.02);

  // Saved to the team workspace, and survives a reload.
  await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 15_000 });
  await page.reload();
  await expect(page.getByTestId("phase-tab-1")).toBeVisible();
  expect(await phaseObjects(page)).toHaveLength(4);

  // ---- Player 2 joins and sees the strat ----
  const p2 = await joinTeam(browser, code, "Sova main", errors);
  await expect(p2.page.getByTestId("strat-card")).toHaveCount(1);
  await expect(p2.page.getByTestId("strat-card")).toContainText("Jett main");
  await p2.page.goto(editorUrl);
  await expect(p2.page.getByTestId("phase-tab-1")).toBeVisible();
  expect(await phaseObjects(p2.page)).toHaveLength(4);

  // The team link doesn't work for someone outside the team.
  await stranger.goto(editorUrl);
  await expect(stranger).toHaveURL(/\/\?denied=1/);

  // ---- Public read-only link ----
  await page.getByTestId("share-button").click();
  await page.getByTestId("make-public-link").click();
  const publicUrl = await page.getByTestId("share-url").inputValue();
  expect(publicUrl).toContain("/view/#");
  const viewerCtx = await browser.newContext();
  const viewer = await viewerCtx.newPage();
  watchErrors(viewer, errors);
  await viewer.goto(publicUrl);
  await expect(viewer.getByRole("heading", { name: "E2E Ascent A exec" })).toBeVisible();
  expect(await phaseObjects(viewer)).toHaveLength(4);
  await expect(viewer.getByTestId("tool-pen")).toHaveCount(0);
  await expect(viewer.getByTestId("import-shared")).toHaveCount(0); // not in any team
  await viewerCtx.close();

  // ---- Admin removes player 2: their access ends ----
  await admin.reload();
  const row = admin.getByTestId("admin-team").filter({ hasText: teamName });
  await row.getByRole("button", { name: "Members" }).click();
  await row.getByTestId("admin-member").filter({ hasText: "Sova main" }).getByRole("button", { name: "Remove" }).click();
  await expect(row.getByTestId("admin-member").filter({ hasText: "Sova main" })).toHaveCount(0);
  await p2.page.goto(editorUrl);
  await expect(p2.page).toHaveURL(/\/\?denied=1/);

  // Player 1 is unaffected.
  await page.reload();
  await expect(page.getByTestId("phase-tab-1")).toBeVisible();

  expect(errors).toEqual([]);
  await Promise.all([adminCtx.close(), strangerCtx.close(), p1.ctx.close(), p2.ctx.close()]);
});

test("damaged public links show a friendly error", async ({ page }) => {
  await page.goto("/view/#garbage");
  await expect(page.getByText("Can't open this strat")).toBeVisible();
});

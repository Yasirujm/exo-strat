import { expect, test, type Page } from "@playwright/test";

type Obj = { id: string; type: string; x?: number; y?: number; text?: string };

/** Objects of the active phase, read through the editor's debug hook. */
async function phaseObjects(page: Page): Promise<Obj[]> {
  return page.evaluate(() => {
    const exo = (window as unknown as { __exo: { editor: { getState: () => { strat: { phases: { objects: Obj[] }[] }; phaseIndex: number } } } }).__exo;
    const s = exo.editor.getState();
    return s.strat.phases[s.phaseIndex].objects;
  });
}

async function canvasBox(page: Page) {
  const box = await page.getByTestId("map-canvas").boundingBox();
  if (!box) throw new Error("canvas not visible");
  return box;
}

/** Screen position of an object, from its Konva node. */
async function objectCenter(page: Page, id: string) {
  return page.evaluate((objId) => {
    const exo = (window as unknown as { __exo: { canvas: () => { stage: { findOne: (s: string) => { getClientRect: () => { x: number; y: number; width: number; height: number } }; container: () => HTMLElement } } } }).__exo;
    const stage = exo.canvas().stage;
    const r = stage.findOne(`#${objId}`).getClientRect();
    const c = stage.container().getBoundingClientRect();
    return { x: c.left + r.x + r.width / 2, y: c.top + r.y + r.height / 2 };
  }, id);
}

test("create a strat, place utility, add a phase, persist, share and import", async ({ page, browser }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your strats" })).toBeVisible();

  // Create
  await page.getByTestId("new-strat").first().click();
  await page.getByLabel("Name").fill("E2E Ascent A exec");
  await page.getByTestId("map-Ascent").click();
  await page.getByTestId("create-strat").click();
  await expect(page).toHaveURL(/\/editor\/\?id=/);

  const box = await canvasBox(page);
  const at = (fx: number, fy: number) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });

  const canvas = page.getByTestId("map-canvas");
  const rel = (fx: number, fy: number) => ({ x: box.width * fx, y: box.height * fy });

  // Clicking an agent only shows its abilities; nothing is placed.
  await page.getByTestId("agent-Brimstone").click();
  await expect(page.getByTestId("ability-Sky Smoke")).toBeVisible();
  expect(await phaseObjects(page)).toHaveLength(0);

  // Agents and abilities are placed by drag and drop.
  await page.getByTestId("agent-Brimstone").dragTo(canvas, { targetPosition: rel(0.45, 0.55) });
  await page.getByTestId("ability-Sky Smoke").dragTo(canvas, { targetPosition: rel(0.55, 0.4) });
  expect((await phaseObjects(page)).map((o) => o.type).sort()).toEqual(["ability", "agent"]);

  // Arrow tool, drag
  await page.getByTestId("tool-arrow").click();
  const a = at(0.4, 0.6);
  const b = at(0.6, 0.45);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();

  // With the arrow tool still active, dragging the smoke moves it instead of drawing.
  const smoke = (await phaseObjects(page)).find((o) => o.type === "ability")!;
  const sp = await objectCenter(page, smoke.id);
  await page.mouse.move(sp.x, sp.y);
  await page.mouse.down();
  await page.mouse.move(sp.x - 80, sp.y + 40, { steps: 8 });
  await page.mouse.up();
  const smokeAfter = (await phaseObjects(page)).find((o) => o.id === smoke.id)!;
  expect(smokeAfter.x!).toBeLessThan(smoke.x! - 0.02);
  expect((await phaseObjects(page)).filter((o) => o.type === "arrow")).toHaveLength(1);

  // Text: typing goes straight into the new label.
  await page.getByTestId("tool-text").click();
  const t = at(0.5, 0.75);
  await page.mouse.click(t.x, t.y);
  await expect(page.getByTestId("inline-text-editor")).toBeFocused();
  await page.keyboard.type("Wait for smoke");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inline-text-editor")).toHaveCount(0);
  // Double-clicking the text edits it in place again.
  await page.getByTestId("tool-select").click();
  const textObj = (await phaseObjects(page)).find((o) => o.type === "text")!;
  const tc = await objectCenter(page, textObj.id);
  await page.mouse.dblclick(tc.x, tc.y);
  await expect(page.getByTestId("inline-text-editor")).toBeFocused();
  await expect(page.getByTestId("inline-text-editor")).toHaveValue("Wait for smoke");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inline-text-editor")).toHaveCount(0);
  // Selecting or creating things never switches the side panel tab by itself.
  await expect(page.getByRole("tab", { name: "Agents" })).toHaveAttribute("aria-selected", "true");
  await expect.poll(async () => (await phaseObjects(page)).find((o) => o.type === "text")).toMatchObject({ text: "Wait for smoke" });

  let objs = await phaseObjects(page);
  expect(objs.map((o) => o.type).sort()).toEqual(["ability", "agent", "arrow", "text"]);

  // Phase 2 copies phase 1; move the agent there.
  await page.getByTestId("add-phase").click();
  await expect(page.getByTestId("phase-tab-1")).toBeVisible();
  await page.getByTestId("tool-pen").click(); // agents move by dragging with any drawing tool too
  const agent = (await phaseObjects(page)).find((o) => o.type === "agent")!;
  const from = await objectCenter(page, agent.id);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 120, from.y - 60, { steps: 8 });
  await page.mouse.up();
  const moved = (await phaseObjects(page)).find((o) => o.id === agent.id)!;
  expect(moved.x!).toBeGreaterThan(agent.x! + 0.02);

  // Phase 1 is untouched.
  await page.getByTestId("phase-tab-0").click();
  expect((await phaseObjects(page)).find((o) => o.id === agent.id)!.x).toBeCloseTo(agent.x!, 5);

  // Autosave, then reload: everything is still there.
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("phase-tab-1")).toBeVisible();
  objs = await phaseObjects(page);
  expect(objs).toHaveLength(4);

  // Share link opens a read-only view in a fresh browser profile.
  await page.getByTestId("share-button").click();
  const url = await page.getByTestId("share-url").inputValue();
  expect(url).toContain("/view/#");

  const other = await browser.newContext();
  const viewer = await other.newPage();
  await viewer.goto(url);
  await expect(viewer.getByRole("heading", { name: "E2E Ascent A exec" })).toBeVisible();
  await expect(viewer.getByTestId("phase-tab-1")).toBeVisible();
  expect(await phaseObjects(viewer)).toHaveLength(4);
  await expect(viewer.getByTestId("tool-pen")).toHaveCount(0); // no editing tools

  // Import into that profile's (empty) library.
  await viewer.getByTestId("import-shared").click();
  await expect(viewer).toHaveURL(/\/editor\/\?id=/);
  expect(await phaseObjects(viewer)).toHaveLength(4);
  await viewer.goto("/");
  await expect(viewer.getByTestId("strat-card")).toHaveCount(1);
  await other.close();
});

test("damaged share links show a friendly error", async ({ page }) => {
  await page.goto("/view/#garbage");
  await expect(page.getByText("Can't open this strat")).toBeVisible();
});

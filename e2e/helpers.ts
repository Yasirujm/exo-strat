import { expect, type Browser, type Page } from "@playwright/test";
import { E2E_ADMIN } from "./local-supabase";

export type Obj = { id: string; type: string; x?: number; y?: number; text?: string };

/** Objects of the active phase, read through the editor's debug hook. */
export async function phaseObjects(page: Page): Promise<Obj[]> {
  return page.evaluate(() => {
    const exo = (window as unknown as { __exo: { editor: { getState: () => { strat: { phases: { objects: Obj[] }[] }; phaseIndex: number } } } }).__exo;
    const s = exo.editor.getState();
    return s.strat.phases[s.phaseIndex].objects;
  });
}

/** Screen position of an object, from its Konva node. */
export async function objectCenter(page: Page, id: string) {
  return page.evaluate((objId) => {
    const exo = (window as unknown as { __exo: { canvas: () => { stage: { findOne: (s: string) => { getClientRect: () => { x: number; y: number; width: number; height: number } }; container: () => HTMLElement } } } }).__exo;
    const stage = exo.canvas().stage;
    const r = stage.findOne(`#${objId}`).getClientRect();
    const c = stage.container().getBoundingClientRect();
    return { x: c.left + r.x + r.width / 2, y: c.top + r.y + r.height / 2 };
  }, id);
}

/** Collects CSP violations and uncaught page errors (tests assert the list stays empty). */
export function watchErrors(page: Page, errors: string[]) {
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy|Refused to/.test(m.text())) errors.push(`csp: ${m.text()}`);
  });
}

export async function joinTeam(browser: Browser, code: string, name: string, errors: string[], opts: { hiddenDisconnectMs?: number } = {}) {
  const ctx = await browser.newContext();
  if (opts.hiddenDisconnectMs) {
    await ctx.addInitScript((ms) => ((window as unknown as { __EXO_HIDDEN_DISCONNECT_MS: number }).__EXO_HIDDEN_DISCONNECT_MS = ms), opts.hiddenDisconnectMs);
  }
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto("/");
  await page.getByLabel("Team code").fill(code);
  await page.getByLabel("Your name in the team").fill(name);
  await page.getByRole("button", { name: "Join team" }).click();
  await expect(page).toHaveURL(/\/team\/\?t=/);
  return { ctx, page };
}

/** Signs in as the local e2e admin and creates a team; returns the admin page and the code. */
export async function adminCreatesTeam(browser: Browser, teamName: string, errors: string[]) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto("/admin/");
  await page.getByLabel("Username or email").fill(E2E_ADMIN.username);
  await page.getByLabel("Password").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("New team name").fill(teamName);
  await page.getByTestId("create-team").click();
  await expect(page.getByTestId("team-code")).toBeVisible({ timeout: 30_000 });
  const code = await page.getByTestId("team-code").inputValue();
  await page.getByRole("button", { name: "I've saved it" }).click();
  return { ctx, page, code };
}

/** Pretend the tab was hidden or shown (browser tab switch). */
export async function setTabHidden(page: Page, hidden: boolean) {
  await page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

/** Counts websocket frames received by a page whose content mentions each event name. */
export function countRealtimeEvents(page: Page, events: string[]) {
  const counts: Record<string, number> = Object.fromEntries(events.map((e) => [e, 0]));
  page.on("websocket", (ws) => {
    ws.on("framereceived", (f) => {
      const text = typeof f.payload === "string" ? f.payload : f.payload.toString("latin1");
      for (const e of events) if (text.includes(e)) counts[e]++;
    });
  });
  return counts;
}

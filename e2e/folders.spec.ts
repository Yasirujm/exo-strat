import { expect, test, type Page } from "@playwright/test";
import { adminCreatesTeam, joinTeam } from "./helpers";

const card = (page: Page, name: string) => page.getByTestId("strat-card").filter({ hasText: name });

async function newStrat(page: Page, libraryUrl: string, name: string) {
  await page.getByTestId("new-strat").first().click();
  await page.getByLabel("Name").fill(name);
  await page.getByTestId("map-Ascent").click();
  await page.getByTestId("create-strat").click();
  await expect(page).toHaveURL(/\/editor\/\?t=.*&id=/);
  await page.goto(libraryUrl);
}

test("folders and archive: create, move, drag, archive, restore, delete, all live for teammates", async ({ browser }) => {
  const errors: string[] = [];
  const admin = await adminCreatesTeam(browser, `Folders ${Date.now()}`, errors);
  const a = await joinTeam(browser, admin.code, "Sova", errors);
  const b = await joinTeam(browser, admin.code, "Sage", errors);
  const page = a.page;
  const mate = b.page;
  const libraryUrl = page.url();

  await newStrat(page, libraryUrl, "Old plan");
  await newStrat(page, libraryUrl, "Fresh plan");
  await expect(page.getByTestId("view-all")).toContainText("2");

  // ---- Create a folder: the library switches to it, empty ----
  await page.getByTestId("new-folder").click();
  await page.getByLabel("Folder name").fill("Retakes");
  await page.getByTestId("save-folder").click();
  await expect(page.getByTestId("folder-Retakes")).toBeVisible();
  await expect(page.getByTestId("empty-view")).toContainText("This folder is empty");
  await expect(mate.getByTestId("folder-Retakes")).toBeVisible(); // live

  // ---- Move to via the card menu ----
  await page.getByTestId("view-all").click();
  await card(page, "Fresh plan").getByRole("button", { name: "Strat options" }).click();
  await page.getByTestId("move-to").click();
  await page.getByRole("menuitem", { name: "Retakes" }).click();
  await expect(card(page, "Fresh plan").getByTestId("card-folder")).toHaveText("Retakes");
  await expect(page.getByTestId("folder-Retakes")).toContainText("1");
  await expect(mate.getByTestId("folder-Retakes")).toContainText("1"); // live
  await mate.getByTestId("folder-Retakes").click();
  await expect(mate.getByTestId("strat-card")).toHaveCount(1);
  await expect(card(mate, "Fresh plan")).toBeVisible();

  // ---- Archive: gone from All (for the teammate too), listed under Archived ----
  await card(page, "Old plan").getByRole("button", { name: "Strat options" }).click();
  await page.getByTestId("archive-toggle").click();
  await expect(card(page, "Old plan")).toHaveCount(0);
  await expect(page.getByTestId("view-archived")).toContainText("1");
  await mate.getByTestId("view-all").click();
  await expect(card(mate, "Old plan")).toHaveCount(0);
  await expect(mate.getByTestId("view-archived")).toContainText("1");

  // ---- New strat while a folder is open lands in that folder; the view survives the editor trip ----
  await page.getByTestId("folder-Retakes").click();
  await newStrat(page, libraryUrl, "Retake B");
  await expect(page.getByTestId("folder-Retakes")).toHaveClass(/text-primary/);
  await expect(card(page, "Retake B")).toBeVisible();
  await expect(page.getByTestId("folder-Retakes")).toContainText("2");

  // ---- Drag an archived strat onto a folder: restored into it ----
  await page.getByTestId("view-archived").click();
  await card(page, "Old plan").dragTo(page.getByTestId("folder-Retakes"));
  await expect(page.getByTestId("view-archived")).toContainText("0");
  await expect(page.getByTestId("folder-Retakes")).toContainText("3");

  // ---- Rename, then delete the folder: strats are kept, back in Unfiled ----
  await page.getByTestId("folder-Retakes").click();
  await page.getByTestId("folder-options").click();
  await page.getByRole("menuitem", { name: "Rename folder" }).click();
  await page.getByLabel("Folder name").fill("Retakes v2");
  await page.getByTestId("save-folder").click();
  await expect(mate.getByTestId("folder-Retakes v2")).toBeVisible(); // live rename
  await page.getByTestId("folder-options").click();
  await page.getByRole("menuitem", { name: "Delete folder" }).click();
  await page.getByTestId("confirm-delete-folder").click();
  await expect(page.getByTestId("folder-Retakes v2")).toHaveCount(0);
  await expect(page.getByTestId("view-unfiled")).toContainText("3");
  await expect(mate.getByTestId("folder-Retakes v2")).toHaveCount(0);
  await expect(mate.getByTestId("view-unfiled")).toContainText("3");

  expect(errors).toEqual([]);
  for (const c of [admin.ctx, a.ctx, b.ctx]) await c.close();
});

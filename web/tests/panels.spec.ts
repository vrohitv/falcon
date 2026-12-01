// Side panels: Source Control's groups share the whole height under the commit box (each scrolling
// when there are more files than fit), headings keep their buttons together; the Source Control
// sidebar and the outline resize by their edge, remember it, and reset on a double-click.
import { test, expect, type Page } from "@playwright/test";
import { writeFileSync, rmSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { join } from "node:path";

const gamma = join(import.meta.dirname, "..", ".e2e", "gamma");
async function gammaID(page: Page) {
  const { repos } = await (await page.request.get("/api/repos")).json();
  return repos.find((r: { name: string }) => r.name === "gamma").id as string;
}
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
async function drag(page: Page, handle: string, dx: number) {
  const b = await box(page, handle);
  await page.mouse.move(b.x + b.width / 2, b.y + 200);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + dx, b.y + 200, { steps: 6 });
  await page.mouse.up();
}

test("Source Control: the groups fill the height and scroll; headings' buttons sit together", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const id = await gammaID(page);
  mkdirSync(join(gamma, "many"), { recursive: true });
  for (let i = 0; i < 40; i++) writeFileSync(join(gamma, "many", `staged-${i}.txt`), "x\n");
  for (let i = 0; i < 40; i++) writeFileSync(join(gamma, "many", `work-${i}.txt`), "y\n");
  execSync("git add many/staged-*", { cwd: gamma });
  try {
    await page.goto(`/r/${id}/`);
    await page.getByRole("button", { name: /Source Control/ }).first().click();
    const groups = page.locator(".git-group");
    await expect(groups).toHaveCount(2);
    await expect(page.locator(".git-group", { hasText: "Changes" }).last().locator(".file-tree-row").first()).toBeVisible();
    // The last group ends where the sidebar ends: no space left over, nothing cut off below the window.
    const sidebar = await box(page, ".git-sidebar");
    const last = (await groups.last().boundingBox())!;
    expect(Math.abs(last.y + last.height - (sidebar.y + sidebar.height))).toBeLessThan(3);
    // Each list scrolls inside its own share.
    for (const g of await groups.all()) {
      const v = g.locator(".file-tree-viewport");
      expect(await v.evaluate((e) => e.scrollHeight > e.clientHeight + 50)).toBe(true);
      expect((await v.boundingBox())!.height).toBeGreaterThan(100);
    }
    // In the Changes heading, Discard all sits right next to Stage all.
    const discard = (await page.locator(".git-group-heading").getByRole("button", { name: "Discard all changes", exact: true }).boundingBox())!;
    const stage = (await page.locator(".git-group-heading").getByRole("button", { name: "Stage all changes", exact: true }).boundingBox())!;
    expect(stage.x - (discard.x + discard.width)).toBeLessThan(16);
  } finally {
    execSync("git reset -q many", { cwd: gamma });
    rmSync(join(gamma, "many"), { recursive: true, force: true });
  }
  expect(errors).toEqual([]);
});

test("the Source Control sidebar and the outline resize by their edge, kept and reset", async ({ page }) => {
  const id = await gammaID(page);
  await page.goto(`/r/${id}/`);
  await page.evaluate(() => ["falcon.gitSidebarWidth", "falcon.outlineWidth"].forEach((k) => localStorage.removeItem(k)));
  await page.reload();
  await page.getByRole("button", { name: /Source Control/ }).first().click();
  const before = (await box(page, ".git-sidebar")).width;
  await drag(page, '[aria-label="Resize Source Control sidebar"]', 140);
  await expect.poll(async () => Math.abs((await box(page, ".git-sidebar")).width - (before + 140))).toBeLessThan(2.5);
  // Kept across a reload.
  await page.reload();
  await page.getByRole("button", { name: /Source Control/ }).first().click();
  await expect.poll(async () => Math.abs((await box(page, ".git-sidebar")).width - (before + 140))).toBeLessThan(2.5);
  // A double-click goes back to the panel's own width.
  await page.locator('[aria-label="Resize Source Control sidebar"]').dblclick();
  await expect.poll(async () => Math.abs((await box(page, ".git-sidebar")).width - (before))).toBeLessThan(2.5);

  // The outline grows leftwards from its left edge.
  await page.goto(`/r/${id}/#README.md`);
  await page.getByRole("button", { name: "Explorer", exact: true }).click();
  await expect(page.locator(".markdown-doc h1")).toBeVisible();
  await page.getByRole("button", { name: "Outline", exact: true }).click();
  const outline = (await box(page, "aside.outline")).width;
  await drag(page, '[aria-label="Resize outline"]', -100);
  await expect.poll(async () => Math.abs((await box(page, "aside.outline")).width - (outline + 100))).toBeLessThan(2.5);
  // The keyboard moves it too.
  await page.locator('[aria-label="Resize outline"]').focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => Math.abs((await box(page, "aside.outline")).width - (outline + 116))).toBeLessThan(2.5);
  await page.evaluate(() => ["falcon.gitSidebarWidth", "falcon.outlineWidth"].forEach((k) => localStorage.removeItem(k)));
});

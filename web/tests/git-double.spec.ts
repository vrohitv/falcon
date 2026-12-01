// Git buttons pressed twice (two clicks in the same instant, faster than the panel can redraw) run their
// action once: staging a file, Stage all, Unstage all, Commit, and Create branch with its switch; and
// the panel ends up showing exactly what the repository holds.
import { test, expect, type Page } from "@playwright/test";
import { writeFileSync, rmSync } from "node:fs";
import { execSync } from "node:child_process";
import { join } from "node:path";

const gamma = join(import.meta.dirname, "..", ".e2e", "gamma");
const git = (args: string) => execSync("git " + args, { cwd: gamma }).toString().trim();
async function gammaID(page: Page) {
  const { repos } = await (await page.request.get("/api/repos")).json();
  return repos.find((r: { name: string }) => r.name === "gamma").id as string;
}

test("every Git button pressed twice acts once, and the panel matches the repository", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/git/commands") && r.method() === "POST") sent.push(JSON.parse(r.postData()!).action);
  });
  const settle = async () => {
    await expect(page.locator(".git-doing")).toHaveCount(0);
    await page.waitForTimeout(400);
  };
  const take = () => sent.splice(0);
  // Two clicks in one task: the second comes before any redraw could disable the button.
  const twice = (loc: ReturnType<Page["locator"]>) => loc.first().evaluate((b: HTMLElement) => (b.click(), b.click()));
  for (let i = 0; i < 3; i++) writeFileSync(join(gamma, `dbl-${i}.txt`), "x\n");
  const head = git("rev-parse HEAD"),
    branch = git("rev-parse --abbrev-ref HEAD");
  try {
    const id = await gammaID(page);
    await page.goto(`/r/${id}/`);
    await page.getByRole("button", { name: /Source Control/ }).first().click();
    const sidebar = page.locator(".git-sidebar");
    await expect(sidebar.getByRole("treeitem").filter({ hasText: "dbl-0.txt" })).toBeVisible();

    await twice(sidebar.getByRole("button", { name: "Stage dbl-0.txt", exact: true }));
    await settle();
    expect(take()).toEqual(["stage"]);
    expect(git("diff --cached --name-only")).toBe("dbl-0.txt");

    await twice(page.locator(".git-group-heading").getByRole("button", { name: "Stage all changes", exact: true }));
    await settle();
    expect(take()).toEqual(["stage"]);
    expect(git("diff --cached --name-only").split("\n").sort()).toEqual(["dbl-0.txt", "dbl-1.txt", "dbl-2.txt"]);

    await twice(page.locator(".git-group-heading").getByRole("button", { name: "Unstage all changes", exact: true }));
    await settle();
    expect(take()).toEqual(["unstage"]);
    expect(git("diff --cached --name-only")).toBe("");

    // Commit pressed twice: one commit.
    await page.locator(".git-group-heading").getByRole("button", { name: "Stage all changes", exact: true }).click();
    await settle();
    take();
    await page.locator("#git-commit-message").fill("pressed twice");
    await twice(page.locator(".git-commit-form button.primary"));
    await settle();
    expect(take()).toEqual(["commit"]);
    expect(git(`rev-list --count ${head}..HEAD`)).toBe("1");
    await expect(page.locator(".git-clean")).toBeVisible();

    // Create branch (and switch to it) pressed twice: one branch, one switch, and no gap in between in
    // which another action could start.
    await page.getByRole("tab", { name: "Branches" }).click();
    await page.locator("#git-branch-name").fill("double-press");
    await twice(page.locator(".git-branch-form button", { hasText: "Create branch" }));
    await settle();
    expect(take()).toEqual(["branch.create", "branch.switch"]);
    expect(git("rev-parse --abbrev-ref HEAD")).toBe("double-press");
    await expect(page.locator(".git-toolbar")).toContainText("double-press");
  } finally {
    git(`checkout -q ${branch}`);
    try {
      git("branch -q -D double-press");
    } catch {}
    git(`reset -q --hard ${head}`);
    for (let i = 0; i < 3; i++) rmSync(join(gamma, `dbl-${i}.txt`), { force: true });
  }
  expect(errors).toEqual([]);
});

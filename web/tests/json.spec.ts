// JSON files as a tree: fold and unfold, Expand all / Collapse all, big arrays in pages, a filter that
// opens the way to its matches, paths and values to copy, comments allowed, a bad file shown as text,
// and a link to a line opening the text at that line.
import { test, expect, type Page } from "@playwright/test";
import { writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const gamma = join(import.meta.dirname, "..", ".e2e", "gamma");
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

async function gammaID(page: Page) {
  const { repos } = await (await page.request.get("/api/repos")).json();
  return repos.find((r: { name: string }) => r.name === "gamma").id as string;
}
function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return () => expect(errors, "page errors").toEqual([]);
}

const config = {
  name: "falcon",
  version: 3,
  enabled: true,
  owner: null,
  nested: { level2: { level3: { deep: "needle-value" } } },
  items: Array.from({ length: 450 }, (_, i) => ({ id: i, name: `item-${i}`, tags: ["a", "b"] })),
};

test("a JSON tree: folds, expand and collapse all, pages, filter, copy, source", async ({ page }) => {
  const done = watch(page);
  const id = await gammaID(page);
  const files = { "config.json": JSON.stringify(config, null, 2), "settings.jsonc": '{\n  // the port\n  "port": 7700,\n  /* list */ "hosts": ["a", "b",],\n}\n', "bad.json": '{"a": 1,, }' };
  for (const [f, text] of Object.entries(files)) writeFileSync(join(gamma, f), text);
  try {
    await page.goto(`/r/${id}/#config.json`);
    const tree = page.locator(".json-tree");
    await expect(tree).toBeVisible();
    await expect(page.getByRole("button", { name: "Preview", exact: true })).toHaveAttribute("aria-pressed", "true");
    // A big file opens its first two levels: nested is open, level2 is folded (with a peek inside).
    const row = (p: string) => tree.locator(`.json-row[data-path="${p}"]`);
    await expect(row("$.name").locator(".json-value")).toHaveText('"falcon"');
    await expect(row("$.nested.level2")).toBeVisible();
    await expect(row("$.nested.level2").locator(".json-peek")).toHaveText("level3");
    await expect(row("$.nested.level2.level3")).toHaveCount(0);
    // A click on the key unfolds it; the arrow folds it again.
    await row("$.nested.level2").locator(".json-key").click();
    await expect(row("$.nested.level2.level3")).toBeVisible();
    await page.getByRole("button", { name: "Collapse $.nested.level2", exact: true }).click();
    await expect(row("$.nested.level2.level3")).toHaveCount(0);
    // 450 items: 200 shown, then more on request.
    await expect(row("$.items").locator(".json-count")).toHaveText("450 items");
    await expect(row("$.items[199]")).toBeVisible();
    await expect(row("$.items[200]")).toHaveCount(0);
    await tree.getByRole("button", { name: "Show 200 more of 250" }).click();
    await expect(row("$.items[399]")).toBeVisible();
    // Expand all reaches the deepest value; Collapse all leaves the root's keys.
    await page.locator(".json-toolbar").getByRole("button", { name: "Expand all" }).click();
    await expect(row("$.nested.level2.level3.deep")).toBeVisible();
    await page.locator(".json-toolbar").getByRole("button", { name: "Collapse all" }).click();
    await expect(row("$.nested.level2")).toHaveCount(0);
    await expect(row("$.nested")).toBeVisible();
    // The filter opens the way to what matches, and counts it.
    await page.getByLabel("Filter JSON").fill("needle");
    await expect(row("$.nested.level2.level3.deep")).toHaveClass(/hit/);
    await expect(page.locator(".json-hits")).toHaveText("1");
    await expect(row("$.items")).toHaveCount(0);
    await page.getByLabel("Filter JSON").fill("");
    // Copy a row's path and its value.
    await row("$.name").hover();
    await page.getByRole("button", { name: "Copy path $.name" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("$.name");
    await row("$.version").hover();
    await page.getByRole("button", { name: "Copy value of $.version" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("3");
    // Source shows the text; Preview the tree again.
    await page.getByRole("button", { name: "Source", exact: true }).click();
    await expect(page.locator(".code-row").first()).toContainText("{");
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(tree).toBeVisible();

    // Comments and trailing commas are accepted, and said to be there.
    await page.goto(`/r/${id}/#settings.jsonc`);
    await expect(page.locator(".json-note")).toHaveText("with comments");
    await expect(page.locator('.json-row[data-path="$.port"] .json-value')).toHaveText("7700");
    await expect(page.locator('.json-row[data-path="$.hosts[1]"] .json-value')).toHaveText('"b"');
    // A file that does not parse says why, and shows its text on request.
    await page.goto(`/r/${id}/#bad.json`);
    await expect(page.locator(".json-error")).toContainText("not valid JSON");
    await page.getByRole("button", { name: "Show source" }).click();
    await expect(page.locator(".code-row").first()).toContainText('{"a": 1,, }');
    // A link to a line of a JSON file opens its text there.
    await page.goto(`/r/${id}/#config.json:5`);
    await expect(page.locator(".code-row.current")).toBeVisible();
    await expect(page.locator(".code-foot span").first()).toContainText("Ln 5");
  } finally {
    for (const f of Object.keys(files)) rmSync(join(gamma, f), { force: true });
  }
  done();
});

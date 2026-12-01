// Edit mode as a person sees it: the editor fills the pane, its text lies exactly over the highlighted
// lines, the caret types where it is drawn, and the file tree stays. Markdown is edited beside a live
// preview of the unsaved text. Every file edited here is put back afterwards.
import { test, expect, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { join } from "node:path";

const dir = join(import.meta.dirname, "..", ".e2e");
const restore = (repo: string, file: string) => execSync(`git checkout -- "${file}"`, { cwd: join(dir, repo) });

async function repoIDs(page: Page) {
  const { repos } = await (await page.request.get("/api/repos")).json();
  return Object.fromEntries(repos.map((x: { name: string; id: string }) => [x.name, x.id])) as Record<string, string>;
}
function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return () => expect(errors, "page errors").toEqual([]);
}
// Where the editor's parts are: the textarea must cover the text area, and the highlighted line under the
// textarea's first visible line must be that line.
const geometry = (page: Page) =>
  page.evaluate(() => {
    const ta = document.querySelector("textarea.editor-text") as HTMLTextAreaElement;
    const stack = document.querySelector(".editor-stack")!.getBoundingClientRect();
    const t = ta.getBoundingClientRect();
    const top = Math.round(ta.scrollTop / 22);
    const rows = [...document.querySelectorAll<HTMLElement>(".editor-highlight > .code-text")];
    const under = rows.find((r) => Math.abs(r.getBoundingClientRect().top - t.top) < 2);
    return {
      covers: Math.abs(t.left - stack.left) < 1 && Math.abs(t.width - stack.width) < 1 && Math.abs(t.height - stack.height) < 1 && t.height > 200,
      glyphsHidden: getComputedStyle(ta).color === "rgba(0, 0, 0, 0)",
      under: (under?.textContent ?? "").replace(/^ $/, ""),
      expected: ta.value.split("\n")[top] ?? "",
      tree: (document.querySelector(".file-tree, .tree, [aria-label='Files']")?.getBoundingClientRect().width ?? 0) > 100,
    };
  });

test("a code file: the editor is laid out, aligned when scrolled, types and saves", async ({ page }) => {
  const done = watch(page);
  const ids = await repoIDs(page);
  try {
    await page.goto(`/r/${ids.alpha}/#big.py:3000`);
    await expect(page.locator(".code-row.current")).toBeVisible();
    await page.getByRole("button", { name: "Edit file" }).click();
    const area = page.locator("textarea.editor-text");
    await expect(area).toBeFocused();
    let g = await geometry(page);
    expect(g.covers, "the textarea covers the text area").toBe(true);
    expect(g.glyphsHidden).toBe(true);
    expect(g.under).toBe(g.expected);
    expect(g.tree, "the file tree stays").toBe(true);
    await expect(page.locator(".editor .code-foot")).toContainText("Ln 3000");
    // Scrolled far: still aligned.
    await area.evaluate((e) => {
      e.scrollTop = 22 * 40000;
      e.dispatchEvent(new Event("scroll"));
    });
    await page.waitForTimeout(100);
    g = await geometry(page);
    expect(g.under).toBe(g.expected);
    // Typing goes where the caret is; Ctrl+S saves it.
    await area.evaluate((e) => {
      e.focus();
      e.setSelectionRange(0, 0);
      e.scrollTop = 0;
      e.dispatchEvent(new Event("scroll"));
    });
    await page.keyboard.type("# edited\n");
    await expect(page.locator(".editor .dirty-dot")).toBeVisible();
    await page.keyboard.press("Control+s");
    await expect(page.locator(".editor .saved-flash")).toBeVisible();
    const disk = await (await page.request.get(`/api/r/${ids.alpha}/file?path=big.py`)).json();
    expect(disk.content.startsWith("# edited\ndef function_0():")).toBe(true);
    // Done goes back to the viewer, showing the saved text.
    await page.getByRole("button", { name: "Done editing" }).click();
    await expect(area).toHaveCount(0);
    await page.evaluate(() => (location.hash = "big.py:1"));
    await expect(page.locator('.code-row[data-line="1"] .code-text')).toHaveText("# edited");
    await expect(page.locator('.code-row[data-line="2"] .code-text')).toHaveText("def function_0():");
  } finally {
    restore("alpha", "big.py");
  }
  done();
});

test("Markdown: edit beside a live preview; Source and Preview switch; saved text is shown after", async ({ page }) => {
  const done = watch(page);
  const ids = await repoIDs(page);
  try {
    await page.goto(`/r/${ids.gamma}/#docs/guide.md`);
    await expect(page.locator(".markdown-doc h1")).toHaveText("Guide");
    // From Preview, Edit opens the editor with the preview beside it.
    await page.getByRole("button", { name: "Edit file" }).click();
    const area = page.locator("textarea.editor-text");
    await expect(area).toBeFocused();
    const live = page.locator(".edit-split.live .markdown-doc");
    await expect(live.locator("h1")).toHaveText("Guide");
    expect((await geometry(page)).covers).toBe(true);
    await expect(page.getByRole("button", { name: "Preview", exact: true })).toHaveAttribute("aria-pressed", "true");
    // Typing shows in the preview before anything is saved.
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\n## Live heading\n\n- an item\n");
    await expect(live.locator("h2", { hasText: "Live heading" })).toBeVisible();
    await expect(live.locator("li")).toHaveText("an item");
    // Source: the editor alone (the edits kept); Preview: side by side again.
    await page.getByRole("button", { name: "Source", exact: true }).click();
    await expect(page.locator(".edit-split.live")).toHaveCount(0);
    await expect(area).toHaveValue(/Live heading/);
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(live.locator("h2", { hasText: "Live heading" })).toBeVisible();
    // Save, then Done: the preview is the saved file.
    await area.focus();
    await page.keyboard.press("Control+s");
    await expect(page.locator(".editor .saved-flash")).toBeVisible();
    await page.getByRole("button", { name: "Done editing" }).click();
    await expect(page.locator(".edit-split")).toHaveCount(0);
    await expect(page.locator(".markdown-doc h2", { hasText: "Live heading" })).toBeVisible();
  } finally {
    restore("gamma", "docs/guide.md");
  }
  done();
});

test("an SVG: Preview while editing asks for a save instead of dropping the edits", async ({ page }) => {
  const done = watch(page);
  const ids = await repoIDs(page);
  try {
    await page.goto(`/r/${ids.gamma}/#assets/logo.svg`);
    await page.getByRole("button", { name: "Source", exact: true }).click();
    await page.getByRole("button", { name: "Edit file" }).click();
    const area = page.locator("textarea.editor-text");
    await expect(area).toBeFocused();
    await page.keyboard.type("<!-- x -->");
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(page.getByText("Save your changes (Ctrl+S) to see the preview")).toBeVisible();
    await expect(area).toHaveValue(/<!-- x -->/);
    // Saved, Preview ends the edit and shows the picture.
    await page.keyboard.press("Control+s");
    await expect(page.locator(".editor .saved-flash")).toBeVisible();
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(area).toHaveCount(0);
  } finally {
    restore("gamma", "assets/logo.svg");
  }
  done();
});

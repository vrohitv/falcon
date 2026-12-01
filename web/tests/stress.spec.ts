// Stress: the viewer and tabs pushed far harder than a person does — hundreds of scroll jumps across a
// 60,000-line file without waiting, tabs switched as fast as the keyboard repeats, the same file reopened
// again and again — and after each, the screen is exactly right, nothing failed, and memory stayed flat.
import { test, expect, type Page } from "@playwright/test";

async function repoIDs(page: Page) {
  const { repos } = await (await page.request.get("/api/repos")).json();
  return Object.fromEntries(repos.map((x: { name: string; id: string }) => [x.name, x.id])) as Record<string, string>;
}
function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => r.status() >= 500 && errors.push(`${r.status()} ${r.url()}`));
  return () => expect(errors, "page errors").toEqual([]);
}
// big.py line n (1-based): "def function_k():", "    return k", "" in turn.
const expected = (n: number) => {
  const k = Math.floor((n - 1) / 3);
  return ["def function_" + k + "():", "    return " + k, ""][(n - 1) % 3];
};
const LH = 22;
const heap = (page: Page) => page.evaluate(() => (performance as any).memory?.usedJSHeapSize ?? 0);

test("hundreds of scroll jumps without waiting: the place it stops on is drawn, right", async ({ page }) => {
  test.setTimeout(90000);
  const done = watch(page);
  const ids = await repoIDs(page);
  await page.goto(`/r/${ids.alpha}/#big.py`);
  await expect(page.locator('.code-row[data-line="1"] .code-text')).toHaveText("def function_0():");
  const viewport = page.locator(".code-viewport");
  const total = 60000;
  // Each round: 40 jumps, one per animation frame (faster than any scrollbar drag), then a stop.
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const before = await heap(page);
  for (let round = 0; round < 8; round++) {
    const targets = Array.from({ length: 40 }, () => Math.floor(rnd() * (total - 50)) + 1);
    await viewport.evaluate(async (e, [targets, LH]) => {
      for (const t of targets) {
        e.scrollTop = (t - 1) * LH;
        await new Promise((r) => requestAnimationFrame(r));
      }
    }, [targets, LH] as const);
    const stop = targets.at(-1)!;
    // The rows where it stopped are drawn with their own text (not blank, not another window's).
    for (const n of [stop, stop + 5, stop + 20]) {
      await expect(page.locator(`.code-row[data-line="${n}"] .code-text`)).toHaveText(expected(n), { timeout: 5000 });
    }
  }
  // A long fling with the wheel through the whole file, then back to the top.
  for (let i = 0; i < 60; i++) await page.mouse.wheel(0, 4000);
  await viewport.evaluate((e) => (e.scrollTop = 0));
  await expect(page.locator('.code-row[data-line="1"] .code-text')).toHaveText("def function_0():");
  // The viewer keeps a bounded number of windows: memory did not grow with the jumps.
  await page.evaluate(() => (window as any).gc?.());
  const after = await heap(page);
  if (before && after) expect(after - before, `heap grew ${((after - before) / 1e6).toFixed(1)} MB`).toBeLessThan(60e6);
  done();
});

test("tabs switched as fast as keys repeat, files reopened: the last one asked for is shown", async ({ page }) => {
  test.setTimeout(90000);
  const done = watch(page);
  const ids = await repoIDs(page);
  const files = ["main.go", "go.mod", "notes.md", "big.py", "internal/greet/greet.go"];
  await page.goto(`/r/${ids.alpha}/#main.go`);
  await expect(page.locator(".code-row").first()).toBeVisible();
  for (const f of files.slice(1)) {
    await page.keyboard.press("Control+p");
    await page.getByRole("textbox", { name: "Go to file" }).fill(f);
    await expect(page.locator(".palette-results > button").first().locator(".palette-path")).toHaveText(f);
    await page.keyboard.press("Enter");
    await expect(page.locator(".tab.active")).toContainText(f.split("/").at(-1)!);
  }
  const tabs = page.locator(".tab [role=tab]");
  await expect(tabs).toHaveCount(files.length);
  // 150 clicks across the tabs with no waiting in between.
  const order: number[] = [];
  for (let i = 0; i < 150; i++) order.push((i * 7 + 3) % files.length);
  await page.evaluate((order) => {
    const buttons = [...document.querySelectorAll<HTMLElement>(".tab [role=tab]")];
    for (const i of order) buttons[i].click();
  }, order);
  const last = await tabs.nth(order.at(-1)!).getAttribute("title");
  await expect(page.locator(".tab.active [role=tab]")).toHaveAttribute("title", last!);
  // What is drawn is that file, not one switched away from mid-load.
  if (last === "big.py") await expect(page.locator('.code-row[data-line="1"] .code-text')).toHaveText("def function_0():");
  else if (last === "notes.md") await expect(page.locator(".markdown-doc h1")).toHaveText("Alpha");
  else await expect(page.locator(".code-row").first()).toBeVisible();
  // Hash navigation hammered too: 60 jumps between files and lines, then the last one wins.
  for (let i = 0; i < 60; i++) {
    const n = 1 + ((i * 997) % 59000);
    await page.evaluate((h) => (location.hash = h), i % 2 ? `big.py:${n}` : "main.go:3");
  }
  await page.evaluate(() => (location.hash = "big.py:30001"));
  await expect(page.locator(".code-row.current .code-text")).toHaveText(expected(30001));
  await expect(page.locator(".code-foot span").first()).toContainText("Ln 30001");
  // Back between two places in the same file goes back there.
  await page.evaluate(() => (location.hash = "big.py:120"));
  await expect(page.locator(".code-foot span").first()).toContainText("Ln 120");
  await page.goBack();
  await expect(page.locator(".code-foot span").first()).toContainText("Ln 30001");
  await expect(page.locator(".code-row.current .code-text")).toHaveText(expected(30001));
  done();
});

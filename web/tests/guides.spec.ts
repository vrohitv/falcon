// Indent guides in the code viewer, as in VS Code: a guide at each level a line is indented under, blank
// lines carrying on the guides around them, 2-space files guided every 2 columns, and the guide of the
// block holding the caret marked (moving with the caret).
import { test, expect, type Page } from "@playwright/test";
import { writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const gamma = join(import.meta.dirname, "..", ".e2e", "gamma");
async function gammaID(page: Page) {
  const { repos } = await (await page.request.get("/api/repos")).json();
  return repos.find((r: { name: string }) => r.name === "gamma").id as string;
}
const guides = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>(".code-row")].map((r) => {
        const t = r.querySelector<HTMLElement>(".code-text")!;
        return [r.dataset.line, [Number(t.style.getPropertyValue("--g") || 0), r.classList.contains("guide-active") ? Number(t.style.getPropertyValue("--ga")) : -1]];
      }),
    ),
  );

test("indent guides: levels, blank lines, the indent step, the caret's block", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const id = await gammaID(page);
  const py = ["class Shape:", "    def area(self):", "        if self.r:", "            for i in range(3):", "                print(i)", "", "            return 1", "        return 0", "", "def main():", "    pass", ""].join("\n");
  const js = ["function f() {", "  if (x) {", "    go();", "  }", "}", ""].join("\n");
  writeFileSync(join(gamma, "guides.py"), py);
  writeFileSync(join(gamma, "guides.js"), js);
  try {
    await page.goto(`/r/${id}/#guides.py:4`);
    await expect(page.locator(".code-row.current")).toBeVisible();
    // [guides, active guide column (-1: none)] per line.
    await expect.poll(async () => (await guides(page))["5"]?.[0]).toBe(4);
    const g = await guides(page);
    expect(g["1"][0]).toBe(0);
    expect(g["2"][0]).toBe(1);
    expect(g["3"][0]).toBe(2);
    expect(g["4"][0]).toBe(3);
    // A blank line inside the block keeps its guides (the lesser of the lines around it).
    expect(g["6"][0]).toBe(3);
    // Between blocks at the top level, no guides.
    expect(g["9"][0]).toBe(0);
    // The caret on "for": the block it opens (line 5) has its guide marked, at the fourth column.
    expect(g["5"][1]).toBe(3);
    expect(g["4"][1]).toBe(-1);
    // The caret moves into "if"'s body: the mark moves to that block's guide, across its lines.
    await page.locator('.code-row[data-line="7"] .code-text').click();
    await expect.poll(async () => (await guides(page))["7"]?.[1]).toBe(2);
    const h = await guides(page);
    expect([h["4"][1], h["5"][1], h["6"][1], h["7"][1]]).toEqual([2, 2, 2, 2]);
    expect(h["8"][1]).toBe(-1);
    // A file indented by 2 spaces is guided every 2 columns.
    await page.goto(`/r/${id}/#guides.js`);
    await expect.poll(async () => (await guides(page))["3"]?.[0]).toBe(2);
    expect(await page.locator(".code-rows").evaluate((e) => e.style.getPropertyValue("--unit"))).toBe("2");
  } finally {
    rmSync(join(gamma, "guides.py"), { force: true });
    rmSync(join(gamma, "guides.js"), { force: true });
  }
  expect(errors).toEqual([]);
});

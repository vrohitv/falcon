// Reading Markdown: the document uses a wide screen, code blocks are highlighted in any language and copy
// in one click, images and links work by reference, the outline lists the headings and goes to them (in
// the preview and while editing), and a link to a heading in another file opens there.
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
// How far a heading is from the top of the scrolled document.
const fromTop = (page: Page, text: string) =>
  page.evaluate((text) => {
    const view = document.querySelector(".doc-view")!.getBoundingClientRect();
    const h = [...document.querySelectorAll(".markdown-doc :is(h1,h2,h3)")].find((e) => e.textContent === text)!;
    return Math.round(h.getBoundingClientRect().top - view.top);
  }, text);

test("wide, references resolved, every language highlighted, Copy on code blocks", async ({ page }) => {
  const done = watch(page);
  const id = await gammaID(page);
  await page.goto(`/r/${id}/#README.md`);
  const doc = page.locator(".markdown-doc");
  await expect(doc.locator("h1")).toHaveText("Gamma");
  // A 1440px window: the document is not a narrow column.
  expect((await doc.boundingBox())!.width).toBeGreaterThan(1000);
  // ![diagram][pic] with [pic]: assets/pic.png — the image from the folder; the definition is not text.
  await expect.poll(() => doc.locator('img[alt="diagram"]').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(64);
  await expect(doc).not.toContainText("[pic]:");
  // A PowerShell block (not in any fixed list) is highlighted, labelled, and copies exactly its code.
  const block = doc.locator(".md-code-block", { has: page.locator('pre[data-lang="powershell"]') });
  await expect(block.locator(".md-code-head span")).toHaveText("powershell");
  await expect(block.locator("code i").first()).toBeVisible();
  await block.getByRole("button", { name: "Copy code" }).click();
  await expect(block.getByRole("button", { name: "Copy code" })).toHaveText("Copied");
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n")).toBe("Get-ChildItem | Where-Object { $_.Length -gt 0 }");
  // [installing][guide-install] with [guide-install]: docs/guide.md#install — opens the guide at Install.
  await doc.getByRole("link", { name: "installing" }).click();
  await expect(page).toHaveURL(/#docs\/guide\.md/);
  await expect(page.locator(".markdown-doc h2.md-target")).toHaveText("Install");
  done();
});

test("the outline lists the headings and goes to them, in the preview and while editing", async ({ page }) => {
  const done = watch(page);
  const id = await gammaID(page);
  const file = join(gamma, "docs", "long.md");
  const body = ["# Long", ""];
  for (let i = 1; i <= 60; i++) body.push(`## Section ${i}`, "", `Text of section ${i}.`, "", "Another paragraph to give it height.", "");
  writeFileSync(file, body.join("\n"));
  try {
    await page.goto(`/r/${id}/#docs/long.md`);
    await expect(page.locator(".markdown-doc h1")).toHaveText("Long");
    await page.getByRole("button", { name: "Outline" }).click();
    const outline = page.locator("aside.outline");
    const entry = (name: string) => outline.getByRole("button", { name, exact: true });
    await expect(outline.locator(".entry.heading")).toHaveCount(61);
    await expect(outline.locator(".title")).toHaveText("On this page");
    // A table of contents: no kind badges or line numbers; sections indented under the title.
    await expect(entry("Section 1")).toHaveText("Section 1");
    const indent = (name: string) => outline.locator(".row", { has: page.getByRole("button", { name, exact: true }) }).evaluate((r) => parseFloat(getComputedStyle(r).paddingLeft));
    expect(await indent("Section 1")).toBeGreaterThan(await indent("Long"));
    // In the preview: the heading comes to the top, without reloading the document, and is marked as
    // the one being read.
    await page.locator(".markdown-doc").evaluate((e) => ((e as any).__same = true));
    await entry("Section 45").click();
    await expect.poll(() => fromTop(page, "Section 45")).toBeLessThan(60);
    expect(await fromTop(page, "Section 45")).toBeGreaterThanOrEqual(0);
    expect(await page.locator(".markdown-doc").evaluate((e) => (e as any).__same)).toBe(true);
    await expect(outline.locator(".row.current")).toHaveText("Section 45");
    // Scrolling the document by hand moves the mark.
    await page.locator(".doc-view").evaluate((e) => (e.scrollTop = 0));
    await expect(outline.locator(".row.current")).toHaveText("Long");
    // The filter narrows the list; Enter goes to the first match.
    const filter = outline.getByLabel("Filter outline");
    await filter.fill("section 3");
    await expect(outline.locator(".entry.heading")).toHaveCount(11);
    await filter.press("Enter");
    await expect.poll(() => fromTop(page, "Section 3")).toBeLessThan(60);
    await filter.fill("");
    // Folding the title hides its sections.
    await outline.getByRole("button", { name: "Collapse Long" }).click();
    await expect(outline.locator(".entry.heading")).toHaveCount(1);
    await outline.getByRole("button", { name: "Expand Long" }).click();
    await expect(outline.locator(".entry.heading")).toHaveCount(61);
    // While editing (beside the live preview): the editor goes to the heading's line.
    await page.getByRole("button", { name: "Edit file" }).click();
    await expect(page.locator("textarea.editor-text")).toBeFocused();
    await entry("Section 50").click();
    const line = body.indexOf("## Section 50") + 1;
    await expect(page.locator(".editor .code-foot")).toContainText(`Ln ${line},`);
    await page.getByRole("button", { name: "Done editing" }).click();
  } finally {
    rmSync(file, { force: true });
  }
  done();
});

test("a code outline: an icon per kind, methods under their type, the caret's declaration marked", async ({ page }) => {
  const done = watch(page);
  const id = await gammaID(page);
  const file = join(gamma, "shapes.go");
  writeFileSync(file, "package shapes\n\ntype Shape interface {\n\tArea() float64\n}\n\ntype Circle struct {\n\tR float64\n}\n\nfunc (c Circle) Area() float64 { return 3.14 * c.R * c.R }\n\nfunc (c *Circle) Grow(f float64) { c.R *= f }\n\nconst Pi = 3.14\n\nfunc New(r float64) Circle { return Circle{R: r} }\n");
  try {
    await page.goto(`/r/${id}/#shapes.go:13`);
    await expect(page.locator(".code-row.current")).toBeVisible();
    await page.getByRole("button", { name: "Outline" }).click();
    const outline = page.locator("aside.outline");
    await expect(outline.locator(".title")).toHaveText("Outline");
    await expect(outline.locator(".entry .name")).toHaveText(["Shape", "Circle", "Area", "Grow", "Pi", "New"]);
    // Grow (on *Circle) and Area sit under Circle; the kinds have their own icons.
    const depth = (name: string) => outline.locator(".row", { has: page.getByRole("button", { name: new RegExp(`${name}$`) }) }).evaluate((r) => parseFloat(getComputedStyle(r).paddingLeft));
    expect(await depth("Grow")).toBeGreaterThan(await depth("Circle"));
    await expect(outline.locator(".row", { hasText: "Shape" }).locator(".kind")).toHaveClass(/iface/);
    await expect(outline.locator(".row", { hasText: "Grow" }).locator(".kind")).toHaveClass(/method/);
    // The caret is on line 13: Grow is marked. A click on New moves the caret there, and the mark.
    await expect(outline.locator(".row.current .name")).toHaveText("Grow");
    await outline.getByRole("button", { name: /New$/ }).click();
    await expect(page.locator(".code-foot span").first()).toContainText("Ln 17");
    await expect(outline.locator(".row.current .name")).toHaveText("New");
  } finally {
    rmSync(file, { force: true });
  }
  done();
});

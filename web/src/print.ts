// Markdown to PDF: the document is rendered as the viewer shows it, on white paper, in a frame of its own,
// and handed to the browser's printer, whose "Save as PDF" writes the file. Nothing leaves the machine and
// no PDF library is shipped: the browser's own layout engine typesets it (fonts, tables, code, images).
import { api } from "./api";
import { cachedContent } from "./filecache";
import { escape, renderMarkdown } from "./markdown";
import { highlightBlocks, rawURL, resolverFor } from "./markdown-doc";

// The page as paper: Falcon's light theme, the document full width, code wrapped instead of cut off,
// and nothing split in a way that reads badly (a heading alone at a page's foot, a row across two pages).
const paper = `
@page { size: auto; margin: 16mm 15mm 18mm; }
html, body { background: #fff !important; margin: 0; height: auto; overflow: visible; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.markdown-doc { max-width: none; margin: 0; padding: 0; font-size: 11pt; }
.markdown pre.md-code { overflow: visible; }
.markdown pre.md-code code { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 9pt; }
.markdown :is(h1, h2, h3, h4, h5, h6) { break-after: avoid; page-break-after: avoid; }
.markdown :is(pre, blockquote, img, tr) { break-inside: avoid; page-break-inside: avoid; }
.markdown .md-table { overflow: visible; }
.markdown img { max-width: 100%; }
.markdown a { color: inherit; }
.markdown .md-code-head { display: none; }
`;

/** Every rule of Falcon's own stylesheets, so the paper uses the same type, tokens and highlighting. */
function appStyles() {
  let css = "";
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) css += rule.cssText + "\n";
    } catch {
      // (a sheet from another origin cannot be read; Falcon has none)
    }
  }
  return css;
}

/** The standalone document for a Markdown file: what is printed. Exported for the tests. */
export async function paperFor(path: string): Promise<string> {
  const f = cachedContent(path) ?? (await api<{ content: string; hash: string }>("/api/file?path=" + encodeURIComponent(path)));
  const body = renderMarkdown(f.content, { resolve: resolverFor(path), raw: rawURL });
  // Highlighted here, before the frame exists, so the frame never changes after it is laid out.
  const holder = document.createElement("div");
  holder.innerHTML = body;
  // On screen images load as they scroll into view; a frame out of sight would never load them.
  for (const img of holder.querySelectorAll("img")) img.removeAttribute("loading");
  await highlightBlocks(holder);
  // The PDF's name is the browser's default file name: the document's own name.
  const title = (path.split("/").pop() || path).replace(/\.(md|markdown|mdx?)$/i, "");
  return `<!doctype html><html data-theme="light" lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${appStyles()}</style><style>${paper}</style></head><body><article class="markdown markdown-doc">${holder.innerHTML}</article></body></html>`;
}

let busy = false;
/** Print a Markdown file (the browser offers "Save as PDF"). One at a time. */
export async function printMarkdown(path: string) {
  if (busy) return;
  busy = true;
  const frame = document.createElement("iframe");
  try {
    const html = await paperFor(path);
    frame.className = "print-frame";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    // Laid out at a page's width but out of sight: printing re-flows it to the paper anyway.
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;height:600px;border:0;visibility:hidden";
    const loaded = new Promise<void>((done) => frame.addEventListener("load", () => done(), { once: true }));
    frame.srcdoc = html;
    document.body.append(frame);
    await loaded;
    const win = frame.contentWindow!,
      doc = frame.contentDocument!;
    // Images and fonts first, or the PDF has holes; a broken image does not hold it up.
    await Promise.race([
      Promise.all([doc.fonts?.ready, ...[...doc.images].map((i) => (i.complete ? null : i.decode().catch(() => {})))]),
      new Promise((r) => setTimeout(r, 5000)),
    ]);
    win.focus();
    win.print(); // returns once the dialog is closed
  } finally {
    // (after the dialog: removing the frame while it is open would cancel the print)
    setTimeout(() => frame.remove(), 1000);
    busy = false;
  }
}

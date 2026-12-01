// What a rendered Markdown document needs from the folder, shared by the document viewer and the PDF
// export: links and images resolved against the file's folder, and code blocks highlighted by the server.
import { api, apiURL } from "./api";

/** A resolver for links and images written in the file at `path`: a repository path, or null if it leaves the folder. */
export function resolverFor(path: string) {
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  return (href: string): string | null => {
    const [target, hashPart] = href.split("#");
    let clean: string;
    try {
      clean = decodeURIComponent(target.split("?")[0]);
    } catch {
      return null;
    }
    if (!clean) return null;
    const out: string[] = [];
    for (const p of (clean.startsWith("/") ? clean.slice(1) : (dir ? dir + "/" : "") + clean).split("/")) {
      if (p === "" || p === ".") continue;
      if (p === "..") {
        if (!out.length) return null;
        out.pop();
      } else out.push(p);
    }
    clean = out.join("/");
    return clean ? clean + (hashPart ? "#" + hashPart : "") : null;
  };
}

/** The URL of a repository file's bytes (for images). */
export const rawURL = (p: string) => apiURL("/api/raw?path=" + encodeURIComponent(p));

// Code blocks: the language's extension, for the server's highlighter.
const ext: Record<string, string> = {
  go: "go", ts: "ts", typescript: "ts", tsx: "tsx", js: "js", javascript: "js", jsx: "jsx", json: "json", py: "py", python: "py",
  rust: "rs", rs: "rs", java: "java", c: "c", cpp: "cpp", "c++": "cpp", sh: "sh", bash: "sh", shell: "sh", zsh: "sh", console: "sh",
  yaml: "yaml", yml: "yaml", toml: "toml", html: "html", css: "css", scss: "scss", sql: "sql", ruby: "rb", rb: "rb", swift: "swift",
  kotlin: "kt", php: "php", diff: "diff", svelte: "svelte", vue: "vue", xml: "xml", dockerfile: "dockerfile", makefile: "makefile", md: "md",
};

// Highlighted blocks by language and text: a live preview re-renders on every pause in typing, and
// only the block being edited is new.
const done = new Map<string, string>();
function remember(key: string, html: string) {
  done.set(key, html);
  if (done.size > 400) done.delete(done.keys().next().value!);
}

/** Highlight every code block under root, all at once (a long README has dozens). */
export async function highlightBlocks(root: ParentNode) {
  const jobs: Promise<void>[] = [];
  for (const pre of root.querySelectorAll<HTMLElement>("pre.md-code[data-lang]")) {
    // Any language the server's highlighter knows by name or alias ("powershell", "c#", "graphql"…); the
    // table above only supplies a file name for the few it would not find by name.
    const lang = pre.dataset.lang || "";
    const e = ext[lang] || lang.replace(/[^\w+#-]/g, "");
    const code = pre.querySelector("code");
    if (!lang || !code || pre.dataset.done) continue;
    pre.dataset.done = "1";
    const text = code.textContent || "",
      key = e + "\u0000" + text,
      hit = done.get(key);
    code.classList.add("code-text");
    if (hit !== undefined) {
      code.innerHTML = hit;
      continue;
    }
    jobs.push(
      api<{ lines: string[] }>("/api/highlight", { method: "POST", body: JSON.stringify({ path: "block." + e, text, lang }) })
        .then((r) => {
          const html = r.lines.join("\n");
          remember(key, html);
          code.innerHTML = html;
        })
        .catch(() => {}),
    );
  }
  await Promise.all(jobs);
}

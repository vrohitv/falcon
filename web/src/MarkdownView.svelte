<script lang="ts">
  // A Markdown document, rendered: headings, tables, task lists, code (highlighted), images from the
  // folder, links to other files (opened in Falcon) and to headings (scrolled to).
  import { api } from "./api";
  import { renderMarkdown } from "./markdown";
  import { highlightBlocks, rawURL, resolverFor } from "./markdown-doc";
  import { tick } from "svelte";
  import { fade } from "./motion";
  let {
    path,
    disk = null,
    text = null,
    startLine = 1,
    anchor = "",
    onopen,
    onheading,
  }: {
    path: string;
    /** Where to open: the heading at or before this source line, or a heading by its id (#install). */
    startLine?: number;
    anchor?: string;
    /** Unsaved text to show instead of the file on disk (the live preview beside the editor). */
    text?: string | null;
    disk?: { path: string; hash: string; exists: boolean; n: number } | null;
    onopen: (path: string, line: number, anchor?: string) => void;
    /** The source line of the heading being read (the last one above the top of the view), as it scrolls. */
    onheading?: (line: number) => void;
  } = $props();
  let html = $state(""),
    error = $state(""),
    hash = "",
    root = $state<HTMLElement>();
  let placed = false;
  function show(content: string) {
    html = renderMarkdown(content, { resolve: resolverFor(path), raw: rawURL, copy: true });
    error = "";
    void tick().then(() => {
      if (!root) return;
      void highlightBlocks(root);
      reading();
      // Opened at a heading (a link to #install, the outline, #README.md:40): once, on the first render.
      if (!placed && text === null) {
        placed = true;
        if (anchor) revealAnchor(anchor, false);
        else if (startLine > 1) revealLine(startLine, false);
      }
    });
  }
  // The heading being read, reported once a frame at most while scrolling.
  let view = $state<HTMLElement>(),
    queued = false;
  function reading() {
    if (queued || !onheading) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!root || !view) return;
      const top = view.getBoundingClientRect().top + 90;
      let line = 0;
      for (const h of root.querySelectorAll<HTMLElement>(":is(h1,h2,h3,h4,h5,h6)[data-line]")) {
        if (h.getBoundingClientRect().top > top) break;
        line = Number(h.dataset.line);
      }
      // At the very end of the document the last heading is the one being read, however short it is.
      if (view.scrollTop + view.clientHeight >= view.scrollHeight - 4) {
        const all = root.querySelectorAll<HTMLElement>(":is(h1,h2,h3,h4,h5,h6)[data-line]");
        if (all.length && view.scrollTop > 0) line = Number(all[all.length - 1].dataset.line);
      }
      onheading?.(line);
    });
  }
  function bring(el: Element | null | undefined, smooth: boolean) {
    if (!el) return;
    el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    el.classList.remove("md-target");
    void (el as HTMLElement).offsetWidth;
    el.classList.add("md-target");
  }
  /** Scrolls to the heading at or before a source line (the outline, a link to a line). */
  export function revealLine(line: number, smooth = true) {
    const heads = [...(root?.querySelectorAll<HTMLElement>("[data-line]") ?? [])];
    let at: HTMLElement | undefined;
    for (const h of heads) if (Number(h.dataset.line) <= line) at = h;
    bring(at ?? heads[0], smooth);
  }
  /** Scrolls to a heading by its id (GitHub's: "Getting started" is #getting-started). */
  export function revealAnchor(id: string, smooth = true) {
    if (!root || !id) return;
    let el: Element | null = null;
    try {
      el = root.querySelector(`#${CSS.escape(decodeURIComponent(id))}`);
    } catch {}
    bring(el, smooth);
  }
  async function copyCode(button: HTMLElement) {
    const code = button.closest(".md-code-block")?.querySelector("pre code")?.textContent ?? "";
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // (no clipboard permission: the selection way)
      const t = document.createElement("textarea");
      t.value = code;
      t.style.cssText = "position:fixed;opacity:0";
      document.body.append(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    button.textContent = "Copied";
    button.classList.add("done");
    setTimeout(() => {
      button.textContent = "Copy";
      button.classList.remove("done");
    }, 1400);
  }
  async function load() {
    if (text !== null) return show(text);
    try {
      const f = await api<{ content: string; hash: string }>("/api/file?path=" + encodeURIComponent(path));
      hash = f.hash;
      show(f.content);
    } catch (e) {
      error = (e as Error).message;
    }
  }
  $effect(() => {
    void path;
    void text;
    void load();
  });
  // The file changed on disk: show the new version.
  $effect(() => {
    if (text === null && disk && disk.path === path && disk.exists && disk.hash && hash && disk.hash !== hash) void load();
  });
  function click(e: MouseEvent) {
    const copy = (e.target as HTMLElement).closest<HTMLElement>(".md-copy");
    if (copy) return void copyCode(copy);
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    if (a.dataset.path) {
      e.preventDefault();
      // A heading in this same document scrolls; another file opens (at its heading, if one is named).
      if (a.dataset.path === path && a.dataset.hash) revealAnchor(a.dataset.hash);
      else onopen(a.dataset.path, Number(a.dataset.line) || 1, a.dataset.hash || undefined);
    } else if (a.dataset.anchor !== undefined) {
      e.preventDefault();
      revealAnchor(a.dataset.anchor);
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="doc-view" bind:this={view} onclick={click} onscroll={reading}>
  {#if error}<div class="inline-error">{error}</div>{/if}
  {#if text !== null}<!-- (live: updated in place as you type, no fade, the scroll kept) -->
    <article class="markdown markdown-doc" bind:this={root}>{@html html}</article>
  {:else}{#key html}<article class="markdown markdown-doc" bind:this={root} in:fade={{ duration: 120 }}>{@html html}</article>{/key}{/if}
</div>

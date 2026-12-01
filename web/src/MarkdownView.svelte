<script lang="ts">
  // A Markdown document, rendered: headings, tables, task lists, code (highlighted), images from the
  // folder, links to other files (opened in Falcon) and to headings (scrolled to).
  import { api } from "./api";
  import { renderMarkdown } from "./markdown";
  import { highlightBlocks, rawURL, resolverFor } from "./markdown-doc";
  import { fade } from "./motion";
  let {
    path,
    disk = null,
    onopen,
  }: {
    path: string;
    disk?: { path: string; hash: string; exists: boolean; n: number } | null;
    onopen: (path: string, line: number) => void;
  } = $props();
  let html = $state(""),
    error = $state(""),
    hash = "",
    root = $state<HTMLElement>();
  async function load() {
    try {
      const f = await api<{ content: string; hash: string }>("/api/file?path=" + encodeURIComponent(path));
      hash = f.hash;
      html = renderMarkdown(f.content, { resolve: resolverFor(path), raw: rawURL });
      error = "";
      queueMicrotask(() => root && highlightBlocks(root));
    } catch (e) {
      error = (e as Error).message;
    }
  }
  $effect(() => {
    void path;
    void load();
  });
  // The file changed on disk: show the new version.
  $effect(() => {
    if (disk && disk.path === path && disk.exists && disk.hash && hash && disk.hash !== hash) void load();
  });
  function click(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    if (a.dataset.path) {
      e.preventDefault();
      onopen(a.dataset.path, Number(a.dataset.line) || 1);
    } else if (a.dataset.anchor !== undefined) {
      e.preventDefault();
      root?.querySelector(`#${CSS.escape(a.dataset.anchor)}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="doc-view" onclick={click}>
  {#if error}<div class="inline-error">{error}</div>{/if}
  {#key html}<article class="markdown markdown-doc" bind:this={root} in:fade={{ duration: 120 }}>{@html html}</article>{/key}
</div>

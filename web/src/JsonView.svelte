<script lang="ts">
  // A JSON file as a tree: objects and arrays fold and unfold (a click on the key or the arrow), the
  // first levels open, Expand all / Collapse all, a filter that opens the way to what matches, and on
  // each row its path and its value to copy. Comments and trailing commas (tsconfig.json, .jsonc) are
  // accepted. Large containers show their children 200 at a time, so a big file stays quick.
  import { api } from "./api";
  import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Copy, Check, Search, X, Braces } from "@lucide/svelte";

  let {
    path,
    disk = null,
    onsource,
  }: {
    path: string;
    disk?: { path: string; hash: string; exists: boolean; n: number } | null;
    /** Show the file as text (it does not parse, or the reader asks). */
    onsource: () => void;
  } = $props();

  type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
  const PAGE = 200;
  const MAX_BYTES = 30 << 20;

  let data = $state<Json | undefined>(undefined),
    error = $state(""),
    loose = $state(false),
    size = $state(0),
    hash = "",
    open = $state(new Set<string>()),
    more = $state(new Map<string, number>()),
    filter = $state(""),
    copied = $state("");

  /** JSON with comments and trailing commas made plain JSON (strings left exactly as they are). */
  function plain(text: string) {
    let out = "",
      i = 0;
    while (i < text.length) {
      const c = text[i];
      if (c === '"') {
        let j = i + 1;
        while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
        out += text.slice(i, j + 1);
        i = j + 1;
      } else if (c === "/" && text[i + 1] === "/") {
        while (i < text.length && text[i] !== "\n") i++;
      } else if (c === "/" && text[i + 1] === "*") {
        const end = text.indexOf("*/", i + 2);
        i = end < 0 ? text.length : end + 2;
      } else {
        out += c;
        i++;
      }
    }
    return out.replace(/,(\s*[\]}])/g, "$1");
  }

  const isContainer = (v: Json): v is Json[] | { [k: string]: Json } => v !== null && typeof v === "object";
  const entries = (v: Json[] | { [k: string]: Json }): [string, Json][] =>
    Array.isArray(v) ? v.map((x, i) => [String(i), x]) : Object.entries(v);
  const child = (p: string, key: string, inArray: boolean) =>
    inArray ? `${p}[${key}]` : /^[A-Za-z_$][\w$]*$/.test(key) ? `${p}.${key}` : `${p}[${JSON.stringify(key)}]`;

  // Every container's path, depth first (for Expand all, and the first levels opened on load).
  function containers(v: Json, p = "$", depth = 0, out: { path: string; depth: number }[] = [], limit = 50000) {
    if (!isContainer(v) || out.length >= limit) return out;
    out.push({ path: p, depth });
    const arr = Array.isArray(v);
    for (const [k, x] of entries(v)) {
      if (out.length >= limit) break;
      containers(x, child(p, k, arr), depth + 1, out, limit);
    }
    return out;
  }

  async function load() {
    try {
      const f = await api<{ content: string; hash: string; size?: number }>("/api/file?path=" + encodeURIComponent(path));
      hash = f.hash;
      size = f.content.length;
      if (size > MAX_BYTES) {
        error = `This file is ${(size / 1048576).toFixed(0)} MB: too large for the tree.`;
        return;
      }
      let parsed: Json;
      try {
        parsed = JSON.parse(f.content);
        loose = false;
      } catch (strict) {
        try {
          parsed = JSON.parse(plain(f.content));
          loose = true;
        } catch {
          throw strict;
        }
      }
      const first = data === undefined;
      data = parsed;
      error = "";
      if (first) {
        // Small files open whole; larger ones their first two levels.
        const all = containers(parsed, "$", 0, [], 400);
        open = new Set(all.length < 400 ? all.map((c) => c.path) : containers(parsed).filter((c) => c.depth < 2).map((c) => c.path));
      }
    } catch (e) {
      error = (e as Error).message;
    }
  }
  $effect(() => {
    void path;
    data = undefined;
    void load();
  });
  // Changed on disk: shown again, what was open kept.
  $effect(() => {
    if (disk && disk.path === path && disk.exists && disk.hash && hash && disk.hash !== hash) void load();
  });

  function toggle(p: string) {
    const next = new Set(open);
    if (next.has(p)) next.delete(p);
    else next.add(p);
    open = next;
  }
  function expandAll() {
    if (data !== undefined) open = new Set(containers(data).map((c) => c.path));
  }
  function collapseAll() {
    open = new Set(["$"]);
    more = new Map();
  }
  function showMore(p: string) {
    more = new Map(more).set(p, (more.get(p) ?? PAGE) + PAGE);
  }

  // The filter: keys and values containing the text, with the containers on the way to them opened.
  const q = $derived(filter.trim().toLowerCase());
  const matches = $derived.by(() => {
    const hits = new Set<string>(),
      along = new Set<string>();
    if (!q || data === undefined) return { hits, along, count: 0 };
    let count = 0;
    const walk = (v: Json, p: string, key: string): boolean => {
      let found = key.toLowerCase().includes(q) || (!isContainer(v) && String(v).toLowerCase().includes(q));
      if (found) {
        hits.add(p);
        count++;
      }
      if (isContainer(v)) {
        const arr = Array.isArray(v);
        for (const [k, x] of entries(v)) if (walk(x, child(p, k, arr), arr ? "" : k)) found = true;
        if (found) along.add(p);
      }
      return found;
    };
    walk(data, "$", "");
    return { hits, along, count };
  });
  const isOpen = (p: string) => (q ? matches.along.has(p) : open.has(p));

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.append(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    copied = what;
    setTimeout(() => copied === what && (copied = ""), 1200);
  }

  const kindOf = (v: Json) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
  function summary(v: Json[] | { [k: string]: Json }) {
    if (Array.isArray(v)) return `${v.length} item${v.length === 1 ? "" : "s"}`;
    const keys = Object.keys(v);
    return `${keys.length} key${keys.length === 1 ? "" : "s"}`;
  }
  // A folded object's first keys, a folded array's first values: a glance at what is inside.
  function peek(v: Json[] | { [k: string]: Json }) {
    const parts = Array.isArray(v)
      ? v.slice(0, 3).map((x) => (isContainer(x) ? (Array.isArray(x) ? "[…]" : "{…}") : JSON.stringify(x)))
      : Object.keys(v).slice(0, 4);
    const total = Array.isArray(v) ? v.length : Object.keys(v).length;
    const text = parts.join(", ") + (total > parts.length ? ", …" : "");
    return text.length > 80 ? text.slice(0, 79) + "…" : text;
  }
  const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
</script>

{#snippet row(key: string | null, value: Json, p: string, depth: number, inArray: boolean, last: boolean)}
  {@const container = isContainer(value)}
  {@const expanded = container && isOpen(p)}
  <div class="json-row" class:hit={q && matches.hits.has(p)} style:--depth={depth} data-path={p}>
    {#if container}<button class="json-fold" class:open={expanded} aria-label={expanded ? `Collapse ${p}` : `Expand ${p}`} aria-expanded={expanded} onclick={() => toggle(p)}
        ><ChevronRight size={12} /></button
      >{:else}<span class="json-fold-space"></span>{/if}
    {#if key !== null}<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <span class="json-key" class:index={inArray} onclick={() => container && toggle(p)}>{inArray ? key : JSON.stringify(key)}</span><span class="json-colon">:</span>{/if}
    {#if container}
      <span class="json-bracket">{Array.isArray(value) ? "[" : "{"}</span>
      {#if !expanded}<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <span class="json-peek" onclick={() => toggle(p)}>{peek(value)}</span><span class="json-bracket">{Array.isArray(value) ? "]" : "}"}</span>{#if !last}<span class="json-comma">,</span>{/if}
      {/if}
      <span class="json-count">{summary(value)}</span>
    {:else}
      <span class="json-value {kindOf(value)}" title={typeof value === "string" && value.length > 120 ? value : undefined}>{JSON.stringify(value)}</span>{#if !last}<span class="json-comma">,</span>{/if}
    {/if}
    <span class="json-actions">
      <button title="Copy path" aria-label={`Copy path ${p}`} onclick={() => copy(p, "path:" + p)}>{#if copied === "path:" + p}<Check size={11} />{:else}$.{/if}</button>
      <button title="Copy value" aria-label={`Copy value of ${p}`} onclick={() => copy(container ? JSON.stringify(value, null, 2) : typeof value === "string" ? value : JSON.stringify(value), "value:" + p)}
        >{#if copied === "value:" + p}<Check size={11} />{:else}<Copy size={11} />{/if}</button
      >
    </span>
  </div>
  {#if expanded}
    {@const list = entries(value)}
    {@const shown = q ? list.filter(([k, x]) => matches.along.has(child(p, k, Array.isArray(value))) || matches.hits.has(child(p, k, Array.isArray(value)))) : list.slice(0, more.get(p) ?? PAGE)}
    {#each shown as [k, x], i (k)}
      {@render row(k, x, child(p, k, Array.isArray(value)), depth + 1, Array.isArray(value), i === list.length - 1)}
    {/each}
    {#if !q && list.length > shown.length}<div class="json-row" style:--depth={depth + 1}>
        <span class="json-fold-space"></span><button class="json-more" onclick={() => showMore(p)}>Show {Math.min(PAGE, list.length - shown.length)} more of {(list.length - shown.length).toLocaleString()}</button>
      </div>{/if}
    <div class="json-row close" style:--depth={depth}><span class="json-fold-space"></span><span class="json-bracket">{Array.isArray(value) ? "]" : "}"}</span>{#if !last}<span class="json-comma">,</span>{/if}</div>
  {/if}
{/snippet}

<div class="json-view">
  <div class="json-toolbar">
    <span class="json-meta"><Braces size={13} />JSON{#if loose}<span class="json-note" title="Comments or trailing commas were allowed">with comments</span>{/if}<span>{bytes(size)}</span></span>
    <label class="json-filter">
      <Search size={12} />
      <input bind:value={filter} placeholder="Filter keys and values" aria-label="Filter JSON" onkeydown={(e) => e.key === "Escape" && (filter = "")} />
      {#if filter}<span class="json-hits">{matches.count.toLocaleString()}</span><button aria-label="Clear filter" onclick={() => (filter = "")}><X size={11} /></button>{/if}
    </label>
    <button class="button small-button" onclick={expandAll} disabled={data === undefined || !!q} title="Expand all"><ChevronsUpDown size={13} />Expand all</button>
    <button class="button small-button" onclick={collapseAll} disabled={data === undefined || !!q} title="Collapse all"><ChevronsDownUp size={13} />Collapse all</button>
  </div>
  <div class="json-body">
    {#if error}<div class="json-error">
        <p><b>This file is not valid JSON.</b> {error}</p>
        <button class="button small-button" onclick={onsource}>Show source</button>
      </div>
    {:else if data !== undefined}
      <div class="json-tree" role="tree" aria-label="JSON">
        {@render row(null, data, "$", 0, false, true)}
      </div>
    {/if}
  </div>
</div>

<style>
  .json-view {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
    background: var(--editor);
  }
  .json-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 7px 15px;
    border-bottom: 1px solid var(--line);
    font-size: 11px;
    color: var(--muted);
  }
  .json-meta {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-right: auto;
  }
  .json-note {
    padding: 0 6px;
    border-radius: 8px;
    background: var(--surface-hover);
    color: var(--subtle);
  }
  .json-filter {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 230px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--input);
    color: var(--subtle);
  }
  .json-filter:focus-within {
    border-color: var(--accent);
  }
  .json-filter input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: none;
    padding: 4px 0;
    font-size: 12px;
    color: var(--text);
    outline: none;
  }
  .json-filter button {
    display: flex;
    padding: 2px;
    border: 0;
    background: none;
    color: var(--subtle);
    cursor: pointer;
  }
  .json-hits {
    font-size: 10px;
    color: var(--accent);
  }
  .json-body {
    flex: 1;
    overflow: auto;
    padding: 10px 0 40px;
  }
  .json-tree {
    font: 13px/22px var(--font-mono);
    font-variant-ligatures: none;
    min-width: max-content;
  }
  .json-row {
    position: relative;
    display: flex;
    align-items: center;
    padding: 0 12px 0 calc(10px + var(--depth) * 18px);
    white-space: pre;
    min-height: 22px;
  }
  .json-row:not(.close):hover {
    background: var(--hover-wash);
  }
  .json-row.hit {
    background: var(--accent-muted);
  }
  .json-fold,
  .json-fold-space {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }
  .json-fold {
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 3px;
    background: none;
    color: var(--subtle);
    cursor: pointer;
  }
  .json-fold:hover {
    color: var(--bright);
    background: var(--surface-hover);
  }
  .json-fold :global(svg) {
    transition: transform 0.12s ease;
  }
  .json-fold.open :global(svg) {
    transform: rotate(90deg);
  }
  .json-key {
    color: var(--syn-property, var(--info));
    cursor: default;
  }
  .json-key.index {
    color: var(--subtle);
  }
  .json-colon,
  .json-comma,
  .json-bracket {
    color: var(--muted);
  }
  .json-colon {
    margin-right: 0.6ch;
  }
  .json-fold,
  .json-fold-space {
    margin-right: 4px;
  }
  .json-peek {
    margin: 0 0.6ch;
  }
  .json-peek {
    color: var(--subtle);
    font-style: italic;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 60ch;
  }
  .json-count {
    margin-left: 8px;
    font: 10.5px var(--font-ui);
    color: var(--subtle);
  }
  .json-value {
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 90ch;
  }
  .json-value.string {
    color: var(--syn-string);
  }
  .json-value.number {
    color: var(--syn-number);
  }
  .json-value.boolean,
  .json-value.null {
    color: var(--syn-keyword);
  }
  .json-actions {
    display: none;
    gap: 2px;
    margin-left: 10px;
  }
  .json-row:hover .json-actions,
  .json-row:focus-within .json-actions {
    display: inline-flex;
  }
  .json-actions button {
    display: grid;
    place-items: center;
    min-width: 20px;
    height: 18px;
    padding: 0 4px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--editor);
    color: var(--muted);
    font: 10px var(--font-mono);
    cursor: pointer;
  }
  .json-actions button:hover {
    color: var(--bright);
  }
  .json-more {
    padding: 1px 8px;
    border: 1px dashed var(--line-strong);
    border-radius: 4px;
    background: none;
    color: var(--accent);
    font: 11px var(--font-ui);
    cursor: pointer;
  }
  .json-error {
    margin: 24px;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    font-size: 13px;
  }
  .json-error p {
    margin: 0 0 10px;
  }
</style>

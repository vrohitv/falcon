<script lang="ts">
  // The outline beside a file. For a document, "On this page": its headings as a tree (indented, with
  // guide lines, sections folding), the one being read marked as it scrolls. For code, its declarations
  // with an icon for each kind, methods under their type, the one at the caret marked. A filter for long
  // ones. A click goes there.
  import { tick } from "svelte";
  import { ChevronRight, PanelRightClose, Search, X } from "@lucide/svelte";
  import Resizer from "./Resizer.svelte";

  type Symbol = { name: string; kind: string; line: number };
  type Row = { name: string; prefix: string; kind: string; line: number; depth: number; parent: number; children: number; index: number };
  let {
    items,
    doc = false,
    active = 0,
    onpick,
    onclose,
  }: {
    items: Symbol[];
    /** A document (Markdown): headings, not declarations. */
    doc?: boolean;
    /** The line being read (the top of the preview) or the caret's line: its entry is marked. */
    active?: number;
    onpick: (line: number) => void;
    onclose: () => void;
  } = $props();

  let filter = $state(""),
    folded = $state(new Set<number>()),
    list = $state<HTMLElement>(),
    panel = $state<HTMLElement>();

  // The tree. A heading's parent is the nearest heading above it of a higher level; a Go method
  // ("Repo.Open") goes under its type when the type is declared in the file.
  const rows = $derived.by((): Row[] => {
    const out: Row[] = [];
    if (doc) {
      const top = Math.min(...items.map((s) => Number(s.kind[1]) || 1));
      const stack: { level: number; index: number }[] = [];
      for (const s of items) {
        const level = Number(s.kind[1]) || 1;
        while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
        const parent = stack.length ? stack[stack.length - 1].index : -1;
        const index = out.length;
        out.push({ name: s.name, prefix: "", kind: s.kind, line: s.line, depth: Math.max(0, level - top), parent, children: 0, index });
        if (parent >= 0) out[parent].children++;
        stack.push({ level, index });
      }
      return out;
    }
    const types = new Map<string, number>();
    for (const s of items) {
      const dot = s.kind === "method" ? s.name.indexOf(".") : -1;
      const owner = dot > 0 ? s.name.slice(0, dot).replace(/^\*/, "") : "";
      const parent = owner && types.has(owner) ? types.get(owner)! : -1;
      const index = out.length;
      out.push({
        name: dot > 0 ? s.name.slice(dot + 1) : s.name,
        prefix: dot > 0 && parent < 0 ? s.name.slice(0, dot + 1) : "",
        kind: s.kind,
        line: s.line,
        depth: parent >= 0 ? 1 : 0,
        parent,
        children: 0,
        index,
      });
      if (parent >= 0) out[parent].children++;
      if (["type", "struct", "interface", "class", "enum", "trait", "record", "union"].includes(s.kind)) types.set(s.name, index);
    }
    // Methods listed right after their type, in file order.
    const ordered: Row[] = [];
    for (const r of out) if (r.parent < 0) {
      ordered.push(r);
      for (const c of out) if (c.parent === r.index) ordered.push(c);
    }
    return ordered;
  });

  // The entry being read: the last one at or before the active line.
  const current = $derived.by(() => {
    let at = -1,
      best = -1;
    for (const r of rows)
      if (r.line <= active && r.line >= best) {
        at = r.index;
        best = r.line;
      }
    return at;
  });

  const hiddenBy = (r: Row): boolean => {
    for (let p = r.parent; p >= 0; p = rows.find((x) => x.index === p)?.parent ?? -1) if (folded.has(p)) return true;
    return false;
  };
  const shown = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    if (q) return rows.filter((r) => (r.prefix + r.name).toLowerCase().includes(q));
    return rows.filter((r) => !hiddenBy(r));
  });

  function toggle(index: number) {
    const next = new Set(folded);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    folded = next;
  }

  // The marked entry stays in sight as the reader moves.
  $effect(() => {
    void current;
    void tick().then(() => list?.querySelector(".current")?.scrollIntoView({ block: "nearest" }));
  });

  // An icon for each kind of declaration: a letter in the kind's colour.
  const glyph: Record<string, [string, string]> = {
    func: ["ƒ", "fn"], function: ["ƒ", "fn"], def: ["ƒ", "fn"], fn: ["ƒ", "fn"],
    method: ["ƒ", "method"],
    type: ["T", "type"], struct: ["S", "type"], record: ["R", "type"], union: ["U", "type"],
    class: ["C", "class"], interface: ["I", "iface"], trait: ["I", "iface"], enum: ["E", "class"],
    const: ["c", "value"], var: ["v", "value"],
    impl: ["◇", "iface"], mod: ["▢", "mod"], namespace: ["▢", "mod"],
  };
  const icon = (kind: string) => glyph[kind] ?? ["•", "fn"];
</script>

<aside class="outline" aria-label="Outline" bind:this={panel}>
  <Resizer target={panel} side="left" key="falcon.outlineWidth" min={180} max={560} label="Resize outline" />
  <header>
    <span class="title">{doc ? "On this page" : "Outline"}</span>
    {#if items.length}<span class="count">{items.length}</span>{/if}
    <button class="icon-button" aria-label="Close outline" title="Close outline" onclick={onclose}><PanelRightClose size={13} /></button>
  </header>
  {#if items.length > 10}<label class="filter">
      <Search size={12} />
      <input bind:value={filter} placeholder={doc ? "Filter headings" : "Filter symbols"} aria-label="Filter outline"
        onkeydown={(e) => {
          if (e.key === "Enter" && shown[0]) onpick(shown[0].line);
          if (e.key === "Escape") filter = "";
        }} />
      {#if filter}<button class="clear" aria-label="Clear filter" onclick={() => (filter = "")}><X size={11} /></button>{/if}
    </label>{/if}
  <nav bind:this={list} class:doc>
    {#each shown as r (r.index)}
      <div class="row depth-{Math.min(r.depth, 5)}" class:current={r.index === current} class:top={doc && r.depth === 0} style:--depth={filter ? 0 : r.depth}>
        {#if doc && r.children && !filter}<button class="fold" class:open={!folded.has(r.index)} aria-label={folded.has(r.index) ? `Expand ${r.name}` : `Collapse ${r.name}`} onclick={() => toggle(r.index)}
            ><ChevronRight size={11} /></button
          >{:else}<span class="fold-space"></span>{/if}
        <button class="entry" class:heading={doc} title={doc ? r.name : `${r.prefix}${r.name} · line ${r.line}`} onclick={() => onpick(r.line)}>
          {#if !doc}<i class="kind {icon(r.kind)[1]}" aria-hidden="true">{icon(r.kind)[0]}</i>{/if}
          <span class="name">{#if r.prefix}<span class="prefix">{r.prefix}</span>{/if}{r.name}</span>
        </button>
      </div>
    {:else}
      <p class="empty">{filter ? "Nothing matches." : doc ? "No headings in this document." : "No declarations found."}</p>
    {/each}
  </nav>
</aside>

<style>
  .outline {
    position: relative;
    width: 248px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-left: 1px solid var(--line);
    background: var(--surface);
  }
  header {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 9px 8px 7px 14px;
    flex-shrink: 0;
  }
  .title {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .count {
    font-size: 10px;
    padding: 0 6px;
    border-radius: 8px;
    background: var(--surface-hover);
    color: var(--subtle);
    line-height: 16px;
  }
  header .icon-button {
    margin-left: auto;
  }
  .filter {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 10px 6px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--input);
    color: var(--subtle);
    flex-shrink: 0;
  }
  .filter:focus-within {
    border-color: var(--accent);
  }
  .filter input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: none;
    padding: 5px 0;
    font-size: 12px;
    color: var(--text);
    outline: none;
  }
  .clear {
    display: flex;
    padding: 2px;
    border: 0;
    background: none;
    color: var(--subtle);
    cursor: pointer;
  }
  nav {
    flex: 1;
    overflow: auto;
    padding: 2px 6px 14px;
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    padding-left: calc(var(--depth) * 14px);
    border-radius: 6px;
  }
  /* Guide lines: one for each level a heading sits under. */
  nav.doc .row:not(.depth-0)::before {
    content: "";
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(var(--depth) * 14px - 6px);
    border-left: 1px solid var(--line);
  }
  .row:hover {
    background: var(--hover-wash);
  }
  .row.current {
    background: var(--accent-muted);
  }
  .row.current::after {
    content: "";
    position: absolute;
    left: 0;
    top: 5px;
    bottom: 5px;
    width: 2px;
    border-radius: 2px;
    background: var(--accent);
  }
  .fold,
  .fold-space {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }
  .fold {
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--subtle);
    cursor: pointer;
    border-radius: 3px;
  }
  .fold :global(svg) {
    transition: transform 0.12s ease;
  }
  .fold.open :global(svg) {
    transform: rotate(90deg);
  }
  .fold:hover {
    color: var(--bright);
  }
  .entry {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 4px 8px 4px 2px;
    border: 0;
    background: none;
    text-align: left;
    color: var(--text);
    font-size: 12px;
    cursor: pointer;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Code: names in the code's font. */
  nav:not(.doc) .name {
    font: 12px var(--font-mono);
  }
  .prefix {
    color: var(--subtle);
  }
  /* Documents: the top level stands out, deeper levels recede. */
  .entry.heading {
    color: var(--muted);
    line-height: 1.35;
    padding-top: 5px;
    padding-bottom: 5px;
  }
  .row.top .entry.heading {
    color: var(--bright);
    font-weight: 600;
  }
  .row.depth-1 .entry.heading {
    color: var(--text);
  }
  .row:is(.depth-3, .depth-4, .depth-5) .entry.heading {
    font-size: 11.5px;
  }
  .row.current .entry,
  .row.current .entry.heading {
    color: var(--accent);
  }
  .kind {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    border-radius: 4px;
    font: 600 10px/1 var(--font-mono);
    font-style: normal;
  }
  .kind.fn {
    color: var(--syn-function, #a970ff);
    background: color-mix(in srgb, var(--syn-function, #a970ff) 14%, transparent);
  }
  .kind.method {
    color: var(--info);
    background: color-mix(in srgb, var(--info) 14%, transparent);
  }
  .kind.type,
  .kind.class {
    color: var(--warning);
    background: color-mix(in srgb, var(--warning) 14%, transparent);
  }
  .kind.iface {
    color: var(--success);
    background: color-mix(in srgb, var(--success) 14%, transparent);
  }
  .kind.value,
  .kind.mod {
    color: var(--muted);
    background: var(--surface-hover);
  }
  .empty {
    padding: 12px 10px;
    font-size: 12px;
    color: var(--subtle);
  }
  @media (max-width: 1270px) {
    .outline {
      width: 210px;
    }
  }
</style>

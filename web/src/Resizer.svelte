<script lang="ts">
  // A side panel's edge, dragged to resize it (as the explorer's): the width is remembered, a
  // double-click goes back to the panel's own width, and the arrow keys move it from the keyboard.
  // The panel must be positioned (relative) for the edge to sit on it.
  let {
    target,
    side = "right",
    min = 180,
    max = 720,
    key,
    label = "Resize panel",
  }: {
    /** The panel resized. */
    target: HTMLElement | undefined;
    /** Which edge of the panel the handle is on (the panel grows towards it). */
    side?: "left" | "right";
    min?: number;
    max?: number;
    /** Where the width is remembered (localStorage). */
    key: string;
    label?: string;
  } = $props();

  let dragging = $state(false),
    width = $state<number | null>(null);

  const limit = (w: number) => Math.round(Math.max(min, Math.min(max, w, innerWidth - 240)));
  function apply(w: number | null, save = true) {
    width = w === null ? null : limit(w);
    if (target) {
      if (width === null) {
        target.style.removeProperty("width");
        target.style.removeProperty("min-width");
      } else {
        target.style.width = width + "px";
        target.style.minWidth = width + "px";
      }
    }
    if (!save) return;
    try {
      if (width === null) localStorage.removeItem(key);
      else localStorage.setItem(key, String(width));
    } catch {}
  }
  // The remembered width, once the panel is there.
  $effect(() => {
    if (!target) return;
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(key));
    } catch {}
    if (saved > 0) apply(saved, false);
  });

  function start(e: PointerEvent) {
    if (!target || e.button !== 0) return;
    e.preventDefault();
    const rect = target.getBoundingClientRect();
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    dragging = true;
    document.body.classList.add("resizing");
    const move = (m: PointerEvent) => apply(side === "right" ? m.clientX - rect.left : rect.right - m.clientX, false);
    const end = () => {
      dragging = false;
      document.body.classList.remove("resizing");
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      apply(width);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }
  function keys(e: KeyboardEvent) {
    if (!target || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const grow = (e.key === "ArrowRight") === (side === "right");
    apply(target.offsetWidth + (grow ? 16 : -16));
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="panel-resizer {side}"
  class:dragging
  role="separator"
  aria-orientation="vertical"
  aria-label={label}
  aria-valuenow={width ?? target?.offsetWidth}
  aria-valuemin={min}
  aria-valuemax={max}
  tabindex="0"
  title="Drag to resize · double-click to reset"
  onpointerdown={start}
  ondblclick={() => apply(null)}
  onkeydown={keys}
></div>

<style>
  .panel-resizer {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 8px;
    z-index: 6;
    cursor: col-resize;
    touch-action: none;
  }
  .panel-resizer.right {
    right: -4px;
  }
  .panel-resizer.left {
    left: -4px;
  }
  .panel-resizer::after {
    content: "";
    position: absolute;
    left: 3px;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--accent);
    opacity: 0;
    transition: opacity 150ms ease;
  }
  .panel-resizer:hover::after,
  .panel-resizer:focus-visible::after,
  .panel-resizer.dragging::after {
    opacity: 0.7;
  }
  .panel-resizer:focus-visible {
    outline: none;
  }
  @media (max-width: 720px) {
    .panel-resizer {
      display: none;
    }
  }
</style>

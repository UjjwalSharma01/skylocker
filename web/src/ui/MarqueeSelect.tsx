import { useEffect, useRef, type RefObject } from "react";

interface CachedItem {
  id: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Buttery 60–144 fps OS-style marquee drag-selection hook.
 * - Caches item bounding rects once on drag start (no layout thrashing on mousemove).
 * - Updates the selection box directly via DOM refs inside requestAnimationFrame
 *   (zero React re-renders just to move the box).
 * - Only calls `onSelect` when the set of selected IDs actually changes.
 * - Only selects `[data-selectable-id]` items inside `surfaceRef` (never sidebar/header/text).
 */
export function useMarqueeSelect(options: {
  surfaceRef: RefObject<HTMLElement | null>;
  boxRef: RefObject<HTMLDivElement | null>;
  onSelect: (ids: number[], additive: boolean) => void;
  enabled?: boolean;
}) {
  const { surfaceRef, boxRef, onSelect, enabled = true } = options;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!enabled) return;
    const surface = surfaceRef.current;
    if (!surface) return;

    let active = false;
    let pointerDown = false;
    let startX = 0;
    let startY = 0;
    let curX = 0;
    let curY = 0;
    let additive = false;
    let rafId = 0;
    let cachedItems: CachedItem[] = [];
    let lastKey = "";

    const hideBox = () => {
      const box = boxRef.current;
      if (!box) return;
      box.style.display = "none";
      box.style.width = "0px";
      box.style.height = "0px";
    };

    const cacheRects = () => {
      const els = surface.querySelectorAll<HTMLElement>("[data-selectable-id]");
      const list: CachedItem[] = [];
      for (let i = 0; i < els.length; i++) {
        const el = els[i]!;
        const id = Number(el.getAttribute("data-selectable-id"));
        if (!Number.isInteger(id)) continue;
        const r = el.getBoundingClientRect();
        list.push({ id, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
      cachedItems = list;
    };

    const updateFrame = () => {
      rafId = 0;
      if (!active) return;

      const left = Math.min(startX, curX);
      const top = Math.min(startY, curY);
      const right = Math.max(startX, curX);
      const bottom = Math.max(startY, curY);

      const box = boxRef.current;
      if (box) {
        box.style.display = "block";
        box.style.transform = `translate3d(${left}px, ${top}px, 0)`;
        box.style.width = `${right - left}px`;
        box.style.height = `${bottom - top}px`;
      }

      const hits: number[] = [];
      for (let i = 0; i < cachedItems.length; i++) {
        const it = cachedItems[i]!;
        if (left < it.right && right > it.left && top < it.bottom && bottom > it.top) {
          hits.push(it.id);
        }
      }

      const key = hits.join(",");
      if (key !== lastKey) {
        lastKey = key;
        onSelectRef.current(hits, additive);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Ignore interactive controls, header/banner/search/footer, and draggable file cards/rows.
      if (
        target.closest(
          "button, a, input, select, textarea, label, [role='menu'], [role='dialog'], [data-selectable-id], [data-no-marquee]",
        )
      ) {
        return;
      }
      pointerDown = true;
      active = false;
      startX = e.clientX;
      startY = e.clientY;
      curX = e.clientX;
      curY = e.clientY;
      additive = e.shiftKey || e.ctrlKey || e.metaKey;
      lastKey = "__init__";
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDown) return;
      curX = e.clientX;
      curY = e.clientY;

      if (!active) {
        if (Math.hypot(curX - startX, curY - startY) < 6) return;
        active = true;
        cacheRects();
        document.body.style.userSelect = "none";
        window.getSelection()?.removeAllRanges();
      }

      if (!rafId) {
        rafId = window.requestAnimationFrame(updateFrame);
      }
    };

    const onPointerUp = () => {
      if (!pointerDown) return;
      pointerDown = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (active) {
        active = false;
        document.body.style.userSelect = "";
        hideBox();
      }
      cachedItems = [];
    };

    const onScroll = () => {
      if (active) cacheRects();
    };

    surface.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.body.style.userSelect = "";
      hideBox();
      surface.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [surfaceRef, boxRef, enabled]);
}

export function MarqueeBox({ boxRef }: { boxRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={boxRef}
      aria-hidden="true"
      className="fixed left-0 top-0 z-50 pointer-events-none rounded-[6px] border border-[#0A66F5] bg-[#0A66F5]/18 will-change-transform"
      style={{ display: "none", width: 0, height: 0 }}
    />
  );
}

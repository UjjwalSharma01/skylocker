import { useEffect, useRef, useState, type RefObject } from "react";

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function intersects(a: Rect, b: DOMRect): boolean {
  const aRight = a.left + a.width;
  const aBottom = a.top + a.height;
  return a.left < b.right && aRight > b.left && a.top < b.bottom && aBottom > b.top;
}

/**
 * Mouse drag-to-select marquee box hook.
 * Starts only when pressing empty space inside `containerRef` (never hijacks
 * dragging individual file cards/rows, buttons, inputs, checkboxes, or links).
 * Selects elements carrying `data-selectable-id="<numeric id>"`.
 */
export function useMarqueeSelect(options: {
  containerRef: RefObject<HTMLElement | null>;
  onSelect: (ids: number[], additive: boolean) => void;
  enabled?: boolean;
}) {
  const { containerRef, onSelect, enabled = true } = options;
  const [rect, setRect] = useState<Rect | null>(null);
  const startRef = useRef<{ x: number; y: number; additive: boolean; active: boolean } | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!enabled) return;
    const container = containerRef.current;
    if (!container) return;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Ignore interactive controls and draggable file cards/rows so file drag-to-folder still works!
      if (
        target.closest(
          "button, a, input, select, textarea, label, [role='menu'], [role='dialog'], [data-selectable-id]",
        )
      ) {
        return;
      }
      startRef.current = {
        x: e.clientX,
        y: e.clientY,
        additive: e.shiftKey || e.ctrlKey || e.metaKey,
        active: false,
      };
    };

    const onMouseMove = (e: MouseEvent) => {
      const s = startRef.current;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.active && Math.hypot(dx, dy) < 6) return;
      s.active = true;

      const box: Rect = {
        left: Math.min(s.x, e.clientX),
        top: Math.min(s.y, e.clientY),
        width: Math.abs(dx),
        height: Math.abs(dy),
      };
      setRect(box);

      const els = container.querySelectorAll<HTMLElement>("[data-selectable-id]");
      const hits: number[] = [];
      for (const el of els) {
        const raw = el.getAttribute("data-selectable-id");
        const id = Number(raw);
        if (!Number.isInteger(id)) continue;
        if (intersects(box, el.getBoundingClientRect())) {
          hits.push(id);
        }
      }
      onSelectRef.current(hits, s.additive);
    };

    const onMouseUp = () => {
      startRef.current = null;
      setRect(null);
    };

    container.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      container.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [containerRef, enabled]);

  return rect;
}

export function MarqueeBox({ rect }: { rect: Rect | null }) {
  if (!rect || rect.width < 2 || rect.height < 2) return null;
  return (
    <div
      aria-hidden="true"
      className="fixed z-50 pointer-events-none rounded-[6px] border border-[#0A66F5] bg-[#0A66F5]/18"
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      }}
    />
  );
}

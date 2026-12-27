import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MenuItemsList, type DriveMenuItem } from "./DriveMenu.tsx";

export interface ContextMenuState {
  x: number;
  y: number;
  items: DriveMenuItem[];
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

export function ContextMenu({ menu, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const submenuElRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    const width = el?.offsetWidth ?? 210;
    const height = el?.offsetHeight ?? Math.max(80, menu.items.length * 36 + 12);
    const pad = 8;
    const left = Math.max(pad, Math.min(menu.x, window.innerWidth - width - pad));
    const top = Math.max(pad, Math.min(menu.y, window.innerHeight - height - pad));
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || submenuElRef.current?.contains(target)) {
        return;
      }
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onCloseAny = (e: Event) => {
      if (submenuElRef.current && e.target instanceof Node && submenuElRef.current.contains(e.target)) {
        return;
      }
      onClose();
    };

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onCloseAny, true);
    window.addEventListener("resize", onCloseAny);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onCloseAny, true);
      window.removeEventListener("resize", onCloseAny);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      style={{
        position: "fixed",
        left: pos.left,
        top: pos.top,
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="z-50 w-max min-w-[180px] max-w-[260px] rounded-[14px] border border-[var(--color-border-subtle)] bg-[#161616] p-1.5 shadow-2xl"
    >
      <MenuItemsList
        items={menu.items}
        onCloseAll={onClose}
        registerSubmenuEl={(el) => {
          submenuElRef.current = el;
        }}
      />
    </div>,
    document.body,
  );
}

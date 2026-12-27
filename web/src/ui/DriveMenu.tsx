import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface DriveMenuItem {
  label: string;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  children?: DriveMenuItem[];
}

interface MenuItemsListProps {
  items: DriveMenuItem[];
  onCloseAll: () => void;
  registerSubmenuEl?: (el: HTMLDivElement | null) => void;
}

/**
 * Renders menu rows with optional nested hover submenus (e.g., "Move to ▸").
 * Shared by both DriveMenu ("...") and ContextMenu (right-click).
 */
export function MenuItemsList({ items, onCloseAll, registerSubmenuEl }: MenuItemsListProps) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [subPos, setSubPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const subRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenIdx(null);
      closeTimerRef.current = null;
    }, 120);
  };

  useEffect(() => {
    return () => {
      cancelClose();
      registerSubmenuEl?.(null);
    };
  }, [registerSubmenuEl]);

  useEffect(() => {
    registerSubmenuEl?.(openIdx !== null ? subRef.current : null);
  }, [openIdx, registerSubmenuEl]);

  const activeItem = openIdx !== null ? items[openIdx] : null;
  const activeChildren = activeItem?.children ?? null;

  useLayoutEffect(() => {
    if (openIdx === null || !activeChildren) return;
    const anchor = rowRefs.current[openIdx];
    const subEl = subRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const subW = subEl?.offsetWidth ?? 190;
    const subH = subEl?.offsetHeight ?? Math.min(280, activeChildren.length * 36 + 12);
    const pad = 8;

    let left = rect.right + 6;
    if (left + subW > window.innerWidth - pad) {
      left = Math.max(pad, rect.left - subW - 6);
    }
    const top = Math.max(pad, Math.min(rect.top - 6, window.innerHeight - subH - pad));
    setSubPos({ left, top });
  }, [openIdx, activeChildren]);

  return (
    <>
      {items.map((item, idx) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const isOpen = openIdx === idx && hasChildren;
        if (hasChildren) {
          return (
            <button
              key={item.label}
              ref={(el) => {
                rowRefs.current[idx] = el;
              }}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              disabled={item.disabled}
              onMouseEnter={() => {
                cancelClose();
                setOpenIdx(idx);
              }}
              onMouseLeave={scheduleClose}
              onClick={(e) => {
                e.stopPropagation();
                cancelClose();
                setOpenIdx((cur) => (cur === idx ? null : idx));
              }}
              className={`flex w-full items-center justify-between gap-4 rounded-[10px] px-3 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 ${
                isOpen ? "bg-[#242424] text-[#F2F2F2]" : "text-[#F2F2F2]/90 hover:bg-[#242424]"
              }`}
            >
              <span className="truncate">{item.label}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true">
                <path d="m9 18 6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          );
        }

        return (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onMouseEnter={scheduleClose}
            onClick={(e) => {
              e.stopPropagation();
              onCloseAll();
              item.onClick?.();
            }}
            className={`block w-full truncate rounded-[10px] px-3 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 ${
              item.danger
                ? "text-[#FF5C5C] hover:bg-[#FF5C5C]/15"
                : "text-[#F2F2F2]/90 hover:bg-[#242424]"
            }`}
          >
            {item.label}
          </button>
        );
      })}

      {activeChildren && activeChildren.length > 0
        ? createPortal(
            <div
              ref={(el) => {
                subRef.current = el;
                registerSubmenuEl?.(el);
              }}
              role="menu"
              style={{
                position: "fixed",
                left: subPos.left,
                top: subPos.top,
              }}
              onMouseEnter={cancelClose}
              onMouseLeave={scheduleClose}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="z-[60] w-max min-w-[168px] max-w-[240px] max-h-[min(320px,calc(100vh-16px))] overflow-y-auto rounded-[14px] border border-[var(--color-border-subtle)] bg-[#161616] p-1.5 shadow-2xl"
            >
              {activeChildren.map((child) => (
                <button
                  key={child.label}
                  type="button"
                  role="menuitem"
                  disabled={child.disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseAll();
                    child.onClick?.();
                  }}
                  className={`block w-full truncate rounded-[10px] px-3 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 ${
                    child.danger
                      ? "text-[#FF5C5C] hover:bg-[#FF5C5C]/15"
                      : "text-[#F2F2F2]/90 hover:bg-[#242424]"
                  }`}
                >
                  {child.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

interface DriveMenuProps {
  items: DriveMenuItem[];
  label?: string;
}

export function DriveMenu({ items, label = "More actions" }: DriveMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; right: number; openUp: boolean }>({
    top: 0,
    right: 0,
    openUp: false,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const submenuElRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const estimatedHeight = items.length * 36 + 16;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(8, window.innerWidth - rect.right),
      openUp,
    });
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        submenuElRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScrollOrResize = (e: Event) => {
      if (submenuElRef.current && e.target instanceof Node && submenuElRef.current.contains(e.target)) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open]);

  return (
    <div className="relative inline-block">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-transparent text-[var(--color-muted)] hover:border-[var(--color-border-subtle)] hover:bg-[#242424] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{
                position: "fixed",
                top: coords.top,
                right: coords.right,
                transform: coords.openUp ? "translateY(-100%)" : undefined,
              }}
              className={`z-50 w-max min-w-[180px] max-w-[260px] rounded-[14px] border border-[var(--color-border-subtle)] bg-[#161616] p-1.5 shadow-2xl ${coords.openUp ? "" : "sl-slide-in"}`}
            >
              <MenuItemsList
                items={items}
                onCloseAll={() => setOpen(false)}
                registerSubmenuEl={(el) => {
                  submenuElRef.current = el;
                }}
              />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

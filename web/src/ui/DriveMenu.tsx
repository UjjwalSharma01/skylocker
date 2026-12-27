import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type MenuIconName =
  | "open"
  | "preview"
  | "download"
  | "share"
  | "telegram"
  | "cloud"
  | "rename"
  | "folder"
  | "all"
  | "pin"
  | "restore"
  | "trash";

export interface DriveMenuItem {
  label: string;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  icon?: MenuIconName;
  children?: DriveMenuItem[];
}

function inferIcon(item: DriveMenuItem): MenuIconName | null {
  if (item.icon) return item.icon;
  const l = item.label.toLowerCase();
  if (l === "open") return "open";
  if (l === "preview") return "preview";
  if (l === "download") return "download";
  if (l.startsWith("share")) return "share";
  if (l.includes("telegram")) return "telegram";
  if (l.includes("skycloud") || l.includes("cloud")) return "cloud";
  if (l === "rename") return "rename";
  if (l === "move to") return "folder";
  if (l === "all files") return "all";
  if (l.includes("pin")) return "pin";
  if (l === "restore") return "restore";
  if (l.includes("trash") || l.includes("delete")) return "trash";
  return null;
}

function MenuIcon({ name, className = "h-[15px] w-[15px] shrink-0" }: { name: MenuIconName; className?: string }) {
  const props = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true as const,
  };
  switch (name) {
    case "open":
      return (
        <svg {...props}>
          <path d="M5 12h14" />
          <path d="m13 6 6 6-6 6" />
        </svg>
      );
    case "preview":
      return (
        <svg {...props}>
          <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" />
          <circle cx="12" cy="12" r="2.75" />
        </svg>
      );
    case "download":
      return (
        <svg {...props}>
          <path d="M12 4v11" />
          <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
          <path d="M5 19.5h14" />
        </svg>
      );
    case "share":
      return (
        <svg {...props}>
          <circle cx="9.5" cy="8.5" r="3.5" />
          <path d="M3 19.5a6.5 6.5 0 0 1 13 0" />
          <path d="M19 8v6M16 11h6" />
        </svg>
      );
    case "telegram":
      return (
        <svg {...props}>
          <path d="m21 4-3.2 15.2a1 1 0 0 1-1.6.6l-4.5-3.4-2.5 2.4a.6.6 0 0 1-1-.4v-3.5L17.5 7 6.8 13.7l-3.7-1.2a.7.7 0 0 1 0-1.3L20.1 3.3A.7.7 0 0 1 21 4Z" />
        </svg>
      );
    case "cloud":
      return (
        <svg {...props}>
          <path d="M7 18h10.5a4.5 4.5 0 0 0 .8-8.9A6 6 0 0 0 6.8 8.3 4 4 0 0 0 7 18Z" />
          <path d="M12 10.5v5M9.8 12.7 12 10.5l2.2 2.2" />
        </svg>
      );
    case "rename":
      return (
        <svg {...props}>
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
          <path d="m14.5 5.5 3 3" />
        </svg>
      );
    case "folder":
      return (
        <svg {...props}>
          <path d="M3 7a2 2 0 0 1 2-2h4.2a2 2 0 0 1 1.4.6l1.4 1.4H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
        </svg>
      );
    case "all":
      return (
        <svg {...props}>
          <path d="M4 7.5 12 3l8 4.5-8 4.5L4 7.5Z" />
          <path d="m4 12.5 8 4.5 8-4.5" />
          <path d="m4 17 8 4.5 8-4.5" />
        </svg>
      );
    case "pin":
      return (
        <svg {...props}>
          <path d="M15 4 20 9l-3 1-3 3 .5 4.5-2-2L8 20l-1-1 4.5-4.5-2-2L14 13l3-3 1-3Z" />
        </svg>
      );
    case "restore":
      return (
        <svg {...props}>
          <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
          <path d="M3.5 3.5v5h5" />
        </svg>
      );
    case "trash":
      return (
        <svg {...props}>
          <path d="M4 7h16" />
          <path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" />
          <path d="M6.5 7 7.4 19a2 2 0 0 0 2 1.8h5.2a2 2 0 0 0 2-1.8L17.5 7" />
          <path d="M10 11.5v5M14 11.5v5" />
        </svg>
      );
  }
}

interface MenuItemsListProps {
  items: DriveMenuItem[];
  onCloseAll: () => void;
  registerSubmenuEl?: (el: HTMLDivElement | null) => void;
}

/**
 * Renders menu rows with crisp VoidBox-style line icons, danger dividers,
 * and optional nested hover submenus (e.g., "Move to ▸").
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
        const icon = inferIcon(item);
        const prev = idx > 0 ? items[idx - 1] : null;
        const showDivider = Boolean(item.danger && prev && !prev.danger);

        return (
          <div key={item.label}>
            {showDivider ? (
              <div className="my-1.5 mx-1.5 h-px bg-[var(--color-border-subtle)]" aria-hidden="true" />
            ) : null}
            {hasChildren ? (
              <button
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
                className={`flex w-full items-center justify-between gap-4 rounded-[10px] px-3 py-2 text-left text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 ${
                  isOpen ? "bg-[#242424] text-[#F2F2F2]" : "text-[#F2F2F2]/90 hover:bg-[#242424]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  {icon ? <MenuIcon name={icon} className="h-[15px] w-[15px] shrink-0 opacity-85" /> : null}
                  <span className="truncate">{item.label}</span>
                </span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true">
                  <path d="m9 18 6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onMouseEnter={scheduleClose}
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseAll();
                  item.onClick?.();
                }}
                className={`flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 ${
                  item.danger
                    ? "text-[#FF5C5C] hover:bg-[#FF5C5C]/15"
                    : "text-[#F2F2F2]/90 hover:bg-[#242424]"
                }`}
              >
                {icon ? (
                  <MenuIcon
                    name={icon}
                    className={`h-[15px] w-[15px] shrink-0 ${item.danger ? "opacity-95" : "opacity-85"}`}
                  />
                ) : null}
                <span className="truncate">{item.label}</span>
              </button>
            )}
          </div>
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
              className="z-[60] w-max min-w-[176px] max-w-[240px] max-h-[min(320px,calc(100vh-16px))] overflow-y-auto rounded-[14px] border border-[var(--color-border-subtle)] bg-[#161616] p-1.5 shadow-2xl"
            >
              {activeChildren.map((child) => {
                const childIcon = inferIcon(child) ?? "folder";
                return (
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
                    className={`flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 ${
                      child.danger
                        ? "text-[#FF5C5C] hover:bg-[#FF5C5C]/15"
                        : "text-[#F2F2F2]/90 hover:bg-[#242424]"
                    }`}
                  >
                    <MenuIcon name={childIcon} className="h-[14px] w-[14px] shrink-0 opacity-75" />
                    <span className="truncate">{child.label}</span>
                  </button>
                );
              })}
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
  compact?: boolean;
}

export function DriveMenu({ items, label = "More actions", compact = false }: DriveMenuProps) {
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
    const estimatedHeight = items.length * 38 + 24;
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
        className={
          compact
            ? "inline-flex h-6 w-6 items-center justify-center rounded-[7px] text-[var(--color-muted)] hover:bg-[#2C2C2C] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
            : "inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-transparent text-[var(--color-muted)] hover:border-[var(--color-border-subtle)] hover:bg-[#242424] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
        }
      >
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={compact ? "h-3.5 w-3.5" : "h-4 w-4"}
          aria-hidden="true"
        >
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
              className={`z-50 w-max min-w-[196px] max-w-[260px] rounded-[14px] border border-[var(--color-border-subtle)] bg-[#161616] p-1.5 shadow-2xl ${coords.openUp ? "" : "sl-slide-in"}`}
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

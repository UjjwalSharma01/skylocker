import { useEffect, useRef, useState } from "react";

export interface DriveMenuItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

interface DriveMenuProps {
  items: DriveMenuItem[];
  label?: string;
}

export function DriveMenu({ items, label = "More actions" }: DriveMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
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

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 z-40 min-w-[160px] rounded-[14px] border border-[var(--color-border-subtle)] bg-[#161616] p-1.5 shadow-2xl sl-slide-in"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                item.onClick();
              }}
              className={`w-full rounded-[10px] px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                item.danger
                  ? "text-[#FF5C5C] hover:bg-[#FF5C5C]/15"
                  : "text-[#F2F2F2]/90 hover:bg-[#242424]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

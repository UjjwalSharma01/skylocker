import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CLOUD_ENABLED } from "../config.ts";

export interface WorkspaceMenuProps {
  current: "telegram" | "cloud";
  telegramSignedIn: boolean;
  cloudSignedIn: boolean;
  onSelectTelegram: () => void;
  onSelectCloud: () => void;
  onGoHome: () => void;
  onLogout: () => void;
  loggingOut?: boolean;
  /** Compact variant for mobile header (opens downward). */
  compact?: boolean;
}

export function WorkspaceMenu({
  current,
  telegramSignedIn,
  cloudSignedIn,
  onSelectTelegram,
  onSelectCloud,
  onGoHome,
  onLogout,
  loggingOut = false,
  compact = false,
}: WorkspaceMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 216,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      const btn = btnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuW = compact ? 220 : Math.max(216, rect.width * 2 + 8);
      const estH = 196;
      const openDown = rect.top < estH + 24;
      const left = Math.max(
        12,
        Math.min(
          compact ? rect.right - menuW : rect.right - menuW,
          window.innerWidth - menuW - 12,
        ),
      );
      const top = openDown
        ? Math.min(window.innerHeight - estH - 12, rect.bottom + 8)
        : Math.max(12, rect.top - estH - 8);
      setCoords({ top, left, width: menuW });
    }

    updatePosition();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        btnRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, compact]);

  function run(action: () => void) {
    setOpen(false);
    action();
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={loggingOut}
        aria-haspopup="menu"
        aria-expanded={open}
        className={
          compact
            ? "inline-flex items-center gap-1 rounded-[10px] border border-[var(--color-border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] whitespace-nowrap cursor-pointer disabled:opacity-50"
            : "flex-1 inline-flex items-center justify-center gap-1 rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-1.5 text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[#222222] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
        }
      >
        <span>{loggingOut ? "Leaving..." : "Options"}</span>
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label="Workspace options"
              style={{ top: coords.top, left: coords.left, width: coords.width }}
              className="fixed z-50 rounded-[16px] border border-[var(--color-border-subtle)] bg-[#161616] p-1.5 shadow-2xl space-y-0.5 text-xs"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => run(onSelectTelegram)}
                className={`w-full flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left transition-colors cursor-pointer ${
                  current === "telegram"
                    ? "bg-[#0A66F5]/18 text-[#F2F2F2]"
                    : "text-[#F2F2F2] hover:bg-[#242424]"
                }`}
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5 text-[#58A6FF]" aria-hidden="true">
                    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0h-.056Zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635Z" />
                  </svg>
                  <span>Telegram</span>
                </span>
                {current === "telegram" ? (
                  <span className="rounded-full bg-[#0A66F5]/25 px-2 py-0.5 text-[10px] font-medium text-[#8EC5FF]">
                    Active
                  </span>
                ) : telegramSignedIn ? (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    Saved
                  </span>
                ) : (
                  <span className="text-[10px] text-[#9A9A9A]">Sign in</span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => run(onSelectCloud)}
                className={`w-full flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left transition-colors cursor-pointer ${
                  current === "cloud"
                    ? "bg-[#0A66F5]/18 text-[#F2F2F2]"
                    : "text-[#F2F2F2] hover:bg-[#242424]"
                }`}
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5 text-[#CFC6FF]" aria-hidden="true">
                    <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
                  </svg>
                  <span>SkyLocker</span>
                </span>
                {current === "cloud" ? (
                  <span className="rounded-full bg-[#0A66F5]/25 px-2 py-0.5 text-[10px] font-medium text-[#8EC5FF]">
                    Active
                  </span>
                ) : !CLOUD_ENABLED ? (
                  <span className="rounded-full bg-[#FFB020]/15 px-2 py-0.5 text-[10px] font-medium text-[#FFD59A]">
                    Soon
                  </span>
                ) : cloudSignedIn ? (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    Saved
                  </span>
                ) : (
                  <span className="text-[10px] text-[#9A9A9A]">Sign in</span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => run(onGoHome)}
                className="w-full flex items-center gap-2 rounded-[10px] px-3 py-2 text-left text-[#F2F2F2] hover:bg-[#242424] transition-colors cursor-pointer"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5 text-[#9A9A9A]" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5Z" />
                </svg>
                <span className="font-medium">Home</span>
              </button>

              <div className="my-1 border-t border-[var(--color-border-subtle)]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => run(onLogout)}
                className="w-full flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left text-[#FF8A8A] hover:bg-[#FF5C5C]/15 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
                  </svg>
                  <span>Log out</span>
                </span>
                <span className="text-[10px] opacity-80">
                  {current === "telegram" ? "Telegram" : "SkyLocker"}
                </span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

import { useEffect } from "react";

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; desc: string }> = [
  { keys: "/", desc: "Focus search bar" },
  { keys: "Ctrl + K", desc: "Focus search bar (quick jump)" },
  { keys: "Ctrl + A", desc: "Select all visible files" },
  { keys: "Drag empty area", desc: "Box-select multiple files" },
  { keys: "Ctrl + V", desc: "Paste a screenshot or file to upload" },
  { keys: "← / →", desc: "Previous / next file inside Preview" },
  { keys: "Esc", desc: "Clear selection or close modal / preview" },
  { keys: "?", desc: "Open / close this shortcuts sheet" },
];

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "?") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0B0B]/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-[24px] border border-[var(--color-border-subtle)] bg-[#161616] p-6 space-y-4 shadow-2xl sl-slide-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-semibold text-lg text-[#F2F2F2]">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-2.5 py-1 text-xs text-[#9A9A9A] hover:text-[#F2F2F2] cursor-pointer"
          >
            Esc
          </button>
        </div>

        <div className="divide-y divide-[#2A2A2A] text-sm">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#D4D4D4] text-xs">{s.desc}</span>
              <kbd className="shrink-0 rounded-[8px] border border-[#2A2A2A] bg-[#0B0B0B] px-2 py-1 font-mono text-[11px] text-[#CFC6FF]">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

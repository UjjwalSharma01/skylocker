import { useEffect, useState } from "react";
import { GITHUB_REPO_URL, GitHubIcon } from "./GitHubLink";

export type ThemeChoice = "dark" | "light" | "system";

const THEME_STORAGE_KEY = "skylocker_theme";

export function getSavedTheme(): ThemeChoice {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "dark" || raw === "light" || raw === "system") return raw;
  } catch {
    // ignore
  }
  return "dark";
}

export function applyTheme(choice: ThemeChoice): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // ignore
  }
  const prefersLight =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: light)").matches;
  const effective = choice === "system" ? (prefersLight ? "light" : "dark") : choice;
  if (effective === "light") {
    document.documentElement.setAttribute("data-theme", "light");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

interface SettingsSheetProps {
  onClose: () => void;
  storageLabel: string;
  storageDetail: string;
  onSignOut: () => void;
  signingOut?: boolean;
  /** Only provided in Own Telegram mode */
  vault?: {
    enabled: boolean;
    onToggle: (next: boolean) => void;
    passphrase: string;
    onPassphraseChange: (next: string) => void;
  };
}

export function SettingsSheet({
  onClose,
  storageLabel,
  storageDetail,
  onSignOut,
  signingOut,
  vault,
}: SettingsSheetProps) {
  const [theme, setTheme] = useState<ThemeChoice>(() => getSavedTheme());
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function selectTheme(next: ThemeChoice) {
    setTheme(next);
    applyTheme(next);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#0B0B0B]/65 backdrop-blur-xs flex justify-end"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] h-full bg-[var(--color-panel)] border-l border-[var(--color-border-subtle)] p-6 flex flex-col justify-between overflow-y-auto shadow-2xl sl-slide-in"
      >
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display font-semibold text-2xl text-[var(--color-ink)]">
              Settings
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-1.5 text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
            >
              Done
            </button>
          </div>

          {/* Theme */}
          <div className="space-y-3 pb-5 border-b border-[var(--color-border-subtle)]">
            <div>
              <p className="text-sm font-medium text-[var(--color-ink)]">Theme</p>
              <p className="text-xs text-[var(--color-muted)]">Choose how SkyLocker looks.</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "dark", label: "Dark", swatch: "bg-[#0B0B0B] border-[#2A2A2A]" },
                  { id: "light", label: "Light", swatch: "bg-[#F7F7F5] border-[#D4D4D0]" },
                  {
                    id: "system",
                    label: "System",
                    swatch: "bg-gradient-to-br from-[#0B0B0B] from-50% to-[#F7F7F5] to-50% border-[#2A2A2A]",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectTheme(opt.id)}
                  className={`rounded-[14px] border p-2.5 text-center space-y-2 transition-all cursor-pointer ${
                    theme === opt.id
                      ? "border-[#0A66F5] ring-2 ring-[#0A66F5]/40 bg-[#0A66F5]/10"
                      : "border-[var(--color-border-subtle)] bg-[var(--color-page)] hover:border-[#3A3A3A]"
                  }`}
                >
                  <span className={`block h-8 w-full rounded-[8px] border ${opt.swatch}`} aria-hidden="true" />
                  <span className="block text-xs font-medium text-[var(--color-ink)]">
                    {opt.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Vault (Own Telegram only) */}
          {vault ? (
            <div className="space-y-3 pb-5 border-b border-[var(--color-border-subtle)]">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[var(--color-ink)]">
                    Vault (encrypt with your passphrase)
                  </p>
                  <p className="text-xs text-[var(--color-muted)]">
                    Encrypts names and files in your browser before Telegram.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={vault.enabled}
                  onClick={() => vault.onToggle(!vault.enabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    vault.enabled ? "bg-[#0A66F5]" : "bg-[#2A2A2A]"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-[#F2F2F2] transition-transform ${
                      vault.enabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {vault.enabled ? (
                <div className="space-y-2.5 pt-1">
                  <div className="flex gap-2">
                    <input
                      type={showKey ? "text" : "password"}
                      value={vault.passphrase}
                      onChange={(e) => vault.onPassphraseChange(e.target.value)}
                      placeholder="Enter Vault passphrase"
                      autoComplete="off"
                      className="flex-1 rounded-[12px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-2 text-sm text-[var(--color-ink)] focus:border-[#0A66F5] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="rounded-[12px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-2 text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                    >
                      {showKey ? "Hide" : "Show"}
                    </button>
                  </div>
                  <p className="rounded-[12px] border border-[#FFB020]/30 bg-[#FFB020]/10 px-3 py-2 text-xs text-[#FFD59A]">
                    If you forget this password, you won&rsquo;t be able to open these files again.
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Storage */}
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-[var(--color-ink)]">Storage</p>
            <p className="text-xs text-[var(--color-ink)] tabular-nums">{storageLabel}</p>
            <p className="text-xs text-[var(--color-muted)]">{storageDetail}</p>
          </div>
        </div>

        {/* Sign out + Open source */}
        <div className="pt-6 border-t border-[var(--color-border-subtle)] space-y-3">
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-4 py-2.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[#222222] transition-colors"
          >
            <GitHubIcon className="h-4 w-4" />
            <span>Open source · Star on GitHub</span>
          </a>
          <button
            type="button"
            disabled={signingOut}
            onClick={onSignOut}
            className="w-full rounded-[14px] border border-[#FF5C5C]/35 bg-[#FF5C5C]/10 px-4 py-3 text-sm font-medium text-[#FF8A8A] hover:bg-[#FF5C5C]/20 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {signingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </aside>
    </div>
  );
}

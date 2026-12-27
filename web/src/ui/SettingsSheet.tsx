import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { GITHUB_REPO_URL, GitHubIcon } from "./GitHubLink";
import {
  createRecoveryBackup,
  restoreFromRecoveryBackup,
  type AutoLockMinutes,
  type VaultRecoveryFile,
} from "../telegram/recovery.ts";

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
    autoLockMinutes: AutoLockMinutes;
    onAutoLockChange: (next: AutoLockMinutes) => void;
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
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [generatedBackup, setGeneratedBackup] = useState<{
    phrase: string;
    file: VaultRecoveryFile;
  } | null>(null);
  const [copiedPhrase, setCopiedPhrase] = useState(false);
  const [showRestore, setShowRestore] = useState(false);
  const [restorePhrase, setRestorePhrase] = useState("");
  const [restoreJson, setRestoreJson] = useState<string | null>(null);
  const [restoreFileName, setRestoreFileName] = useState<string | null>(null);
  const recoveryInputRef = useRef<HTMLInputElement>(null);

  async function handleCreateBackup() {
    if (!vault?.passphrase) {
      setRecoveryError("Enter your Vault passphrase first.");
      return;
    }
    setRecoveryBusy(true);
    setRecoveryError(null);
    setRecoveryNotice(null);
    setCopiedPhrase(false);
    try {
      const backup = await createRecoveryBackup(vault.passphrase);
      setGeneratedBackup(backup);
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : "Could not create recovery backup.");
    } finally {
      setRecoveryBusy(false);
    }
  }

  function handleDownloadRecoveryFile() {
    if (!generatedBackup) return;
    const blob = new Blob([JSON.stringify(generatedBackup.file, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `skylocker-vault-recovery-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setRecoveryNotice("Recovery file downloaded. Save both the file and your 12 words safely.");
  }

  async function handleCopyPhrase() {
    if (!generatedBackup) return;
    try {
      await navigator.clipboard.writeText(generatedBackup.phrase);
      setCopiedPhrase(true);
      setTimeout(() => setCopiedPhrase(false), 1800);
    } catch {
      setRecoveryError("Could not copy automatically. Select and copy the 12 words manually.");
    }
  }

  async function handlePickRecoveryFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRestoreJson(text);
      setRestoreFileName(file.name);
      setRecoveryError(null);
    } catch {
      setRecoveryError("Could not read that recovery file.");
    }
    e.target.value = "";
  }

  async function handleRestoreBackup() {
    if (!vault || !restoreJson) {
      setRecoveryError("Choose your recovery .json file first.");
      return;
    }
    setRecoveryBusy(true);
    setRecoveryError(null);
    setRecoveryNotice(null);
    try {
      const recovered = await restoreFromRecoveryBackup(restoreJson, restorePhrase);
      vault.onToggle(true);
      vault.onPassphraseChange(recovered);
      setShowRestore(false);
      setRestorePhrase("");
      setRestoreJson(null);
      setRestoreFileName(null);
      setRecoveryNotice("Vault unlocked from recovery backup.");
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : "Could not restore Vault.");
    } finally {
      setRecoveryBusy(false);
    }
  }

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

                  {/* Auto-lock timer */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--color-ink)]">
                        Auto-lock when idle
                      </span>
                      <select
                        aria-label="Vault auto-lock timer"
                        value={vault.autoLockMinutes}
                        onChange={(e) =>
                          vault.onAutoLockChange(Number(e.target.value) as AutoLockMinutes)
                        }
                        className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-2.5 py-1 text-xs text-[var(--color-ink)] focus:border-[#0A66F5] focus:outline-none"
                      >
                        <option value={0} className="bg-[#161616]">Off</option>
                        <option value={5} className="bg-[#161616]">5 min</option>
                        <option value={15} className="bg-[#161616]">15 min</option>
                        <option value={30} className="bg-[#161616]">30 min</option>
                      </select>
                    </div>
                    <p className="text-[11px] text-[var(--color-muted)]">
                      Clears your Vault passphrase from memory after inactivity.
                    </p>
                  </div>

                  {/* Recovery backup actions */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={recoveryBusy || !vault.passphrase}
                      onClick={() => void handleCreateBackup()}
                      className="flex-1 rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-2 text-xs font-medium text-[var(--color-ink)] hover:bg-[#222222] disabled:opacity-50 cursor-pointer"
                    >
                      {recoveryBusy ? "Working..." : "Create recovery kit"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRestore((v) => !v);
                        setRecoveryError(null);
                      }}
                      className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-2 text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                    >
                      Restore
                    </button>
                  </div>

                  {generatedBackup ? (
                    <div className="rounded-[14px] border border-[#0A66F5]/40 bg-[#0A66F5]/10 p-3 space-y-2.5">
                      <p className="text-xs font-medium text-[#F2F2F2]">
                        Save these 12 words + download the recovery file:
                      </p>
                      <p className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] p-2.5 font-mono text-[11px] leading-relaxed text-[#CFC6FF] break-words select-all">
                        {generatedBackup.phrase}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyPhrase()}
                          className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-3 py-1.5 text-xs text-[#F2F2F2] hover:bg-[#222222] cursor-pointer"
                        >
                          {copiedPhrase ? "Copied" : "Copy words"}
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadRecoveryFile}
                          className="flex-1 rounded-[10px] bg-[#0A66F5] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0854cc] cursor-pointer"
                        >
                          Download .json
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {showRestore ? (
                    <div className="rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] p-3 space-y-2">
                      <input
                        ref={recoveryInputRef}
                        type="file"
                        accept="application/json,.json"
                        onChange={(e) => void handlePickRecoveryFile(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => recoveryInputRef.current?.click()}
                        className="w-full rounded-[10px] border border-dashed border-[var(--color-border-subtle)] px-3 py-2 text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer truncate"
                      >
                        {restoreFileName ? `Selected: ${restoreFileName}` : "Choose recovery .json file"}
                      </button>
                      <input
                        type="text"
                        value={restorePhrase}
                        onChange={(e) => setRestorePhrase(e.target.value)}
                        placeholder="Enter 12-word recovery phrase"
                        autoComplete="off"
                        className="w-full rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-3 py-2 text-xs text-[var(--color-ink)] focus:border-[#0A66F5] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={recoveryBusy || !restoreJson || !restorePhrase.trim()}
                        onClick={() => void handleRestoreBackup()}
                        className="w-full rounded-[10px] bg-[#0A66F5] px-3 py-2 text-xs font-medium text-white hover:bg-[#0854cc] disabled:opacity-50 cursor-pointer"
                      >
                        Unlock Vault from backup
                      </button>
                    </div>
                  ) : null}

                  {recoveryError ? (
                    <p className="text-xs text-[#FF8A8A]">{recoveryError}</p>
                  ) : null}
                  {recoveryNotice ? (
                    <p className="text-xs text-[#6EE7B7]">{recoveryNotice}</p>
                  ) : null}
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

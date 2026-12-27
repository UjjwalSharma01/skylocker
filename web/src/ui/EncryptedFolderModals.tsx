import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  createRecoveryBackup,
  restoreFromRecoveryBackup,
  type VaultRecoveryFile,
} from "../telegram/recovery.ts";
import { decryptBytesInBrowser, encryptFileInBrowser } from "../telegram/e2ee.ts";

const VERIFY_SENTINEL = "SL_FOLDER_OK";

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function createFolderVerifyToken(passphrase: string): Promise<string> {
  const sentinel = new File([new TextEncoder().encode(VERIFY_SENTINEL)], "v", {
    type: "text/plain",
  });
  const enc = await encryptFileInBrowser(sentinel, passphrase);
  const bytes = new Uint8Array(await enc.blob.arrayBuffer());
  return bytesToBase64(bytes);
}

export async function verifyFolderPassphrase(
  encVerify: string,
  passphrase: string,
): Promise<boolean> {
  try {
    const bytes = base64ToBytes(encVerify);
    const dec = await decryptBytesInBrowser(bytes, passphrase);
    return new TextDecoder().decode(dec.bytes) === VERIFY_SENTINEL;
  } catch {
    return false;
  }
}

interface CreateFolderModalProps {
  existingNames: string[];
  onClose: () => void;
  onCreate: (opts: {
    name: string;
    encrypted: boolean;
    encVerify?: string;
    passphrase?: string;
  }) => Promise<void>;
}

export function CreateFolderModal({
  existingNames,
  onClose,
  onCreate,
}: CreateFolderModalProps) {
  const [step, setStep] = useState<"form" | "backup">("form");
  const [name, setName] = useState("");
  const [encrypt, setEncrypt] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [backup, setBackup] = useState<{ phrase: string; file: VaultRecoveryFile } | null>(null);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);

  useEffect(() => {
    if (step !== "backup" || countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [step, countdown]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError("Enter a folder name.");
      return;
    }
    if (existingNames.some((n) => n.toLowerCase() === clean.toLowerCase())) {
      setError("You already have a folder with that name.");
      return;
    }
    if (!encrypt) {
      setBusy(true);
      setError(null);
      try {
        await onCreate({ name: clean, encrypted: false });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not create folder.");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (passphrase.length < 4) {
      setError("Passphrase must be at least 4 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const [createdBackup, token] = await Promise.all([
        createRecoveryBackup(passphrase),
        createFolderVerifyToken(passphrase),
      ]);
      setBackup(createdBackup);
      setVerifyToken(token);
      setCountdown(3);
      setStep("backup");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare encrypted folder.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmEncrypted() {
    if (countdown > 0 || !verifyToken || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCreate({
        name: name.trim(),
        encrypted: true,
        encVerify: verifyToken,
        passphrase,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create encrypted folder.");
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadJson() {
    if (!backup) return;
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "folder";
    const blob = new Blob([JSON.stringify(backup.file, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `skylocker-folder-${slug}-recovery.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDownloaded(true);
  }

  async function handleCopyWords() {
    if (!backup) return;
    try {
      await navigator.clipboard.writeText(backup.phrase);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy automatically. Select and copy the 12 words manually.");
    }
  }

  const words = backup ? backup.phrase.split(" ") : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0B0B]/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New folder"
      onClick={() => !busy && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[20px] border border-[#262626] bg-[#141414] overflow-hidden shadow-2xl"
      >
        <div className="h-[2px] w-full bg-[#0A66F5]" aria-hidden="true" />
        <div className="p-6 space-y-4">
          {step === "form" ? (
            <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display font-semibold text-xl text-[#F2F2F2]">
                  New folder
                </h2>
                <p className="text-xs text-[#9A9A9A]">
                  Create a folder to organize your files.
                </p>
              </div>

              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder="Folder name"
                autoFocus
                maxLength={80}
                className="w-full rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3.5 py-2.5 text-sm text-[#F2F2F2] placeholder:text-[#666] focus:border-[#0A66F5] focus:outline-none"
              />

              <label className="flex items-start gap-2.5 rounded-[12px] border border-[#262626] bg-[#0B0B0B] px-3.5 py-3 text-xs text-[#D4D4D4] cursor-pointer hover:border-[#0A66F5]/45 transition-colors">
                <input
                  type="checkbox"
                  checked={encrypt}
                  onChange={(e) => {
                    setEncrypt(e.target.checked);
                    setError(null);
                  }}
                  className="mt-0.5 shrink-0 accent-[#0A66F5]"
                />
                <span className="space-y-0.5">
                  <span className="block font-medium text-[#F2F2F2]">
                    Encrypt this folder
                  </span>
                  <span className="block text-[11px] text-[#9A9A9A]">
                    Files uploaded here are encrypted in your browser with this folder&apos;s own passphrase.
                  </span>
                </span>
              </label>

              {encrypt ? (
                <div className="space-y-1.5">
                  <label htmlFor="folder-pass" className="block text-xs font-medium text-[#D4D4D4]">
                    Folder passphrase (min 4 characters)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="folder-pass"
                      type={showPass ? "text" : "password"}
                      value={passphrase}
                      onChange={(e) => {
                        setPassphrase(e.target.value);
                        setError(null);
                      }}
                      placeholder="Unique passphrase for this folder"
                      minLength={4}
                      required
                      className="flex-1 min-w-0 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3.5 py-2.5 text-sm text-[#F2F2F2] placeholder:text-[#666] focus:border-[#0A66F5] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="shrink-0 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3 py-2.5 text-xs font-medium text-[#D4D4D4] hover:bg-[#1F1F1F] cursor-pointer"
                    >
                      {showPass ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>
              ) : null}

              {error ? (
                <div role="alert" className="rounded-[12px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-3.5 py-2 text-xs text-[#FF9B9B]">
                  {error}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="rounded-[12px] border border-[#2A2A2A] px-4 py-2 text-xs font-medium text-[#9A9A9A] hover:text-[#F2F2F2] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !name.trim() || (encrypt && passphrase.length < 4)}
                  className="rounded-[12px] bg-[#0A66F5] px-4 py-2 text-xs font-semibold text-[#F2F2F2] hover:bg-[#1E75FF] disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "Preparing…" : encrypt ? "Continue" : "Create folder"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display font-semibold text-xl text-[#F2F2F2]">
                  Save recovery kit for &ldquo;{name.trim()}&rdquo;
                </h2>
                <p className="text-xs text-[#FF9B9B] leading-relaxed">
                  Remember your passphrase or save both items below. If you lose them, every file in this folder will be permanently inaccessible.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5 rounded-[12px] border border-[#262626] bg-[#0B0B0B] p-2.5">
                {words.map((w, i) => (
                  <div
                    key={`${w}-${i}`}
                    className="rounded-[8px] border border-[#202020] bg-[#141414] px-2 py-1.5 text-[11px] font-mono text-[#E5E5E5] flex items-center gap-1 min-w-0"
                  >
                    <span className="text-[#666] tabular-nums shrink-0">{i + 1}.</span>
                    <span className="truncate">{w}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyWords()}
                  className="flex-1 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3 py-2 text-xs font-medium text-[#E5E5E5] hover:bg-[#1F1F1F] cursor-pointer"
                >
                  {copied ? "Copied ✓" : "Copy 12 words"}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="flex-1 rounded-[12px] border border-[#0A66F5]/40 bg-[#0A66F5]/12 px-3 py-2 text-xs font-medium text-[#9CC2FF] hover:bg-[#0A66F5]/22 cursor-pointer"
                >
                  {downloaded ? "Downloaded ✓" : "Download .json"}
                </button>
              </div>

              {error ? (
                <div role="alert" className="rounded-[12px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-3.5 py-2 text-xs text-[#FF9B9B]">
                  {error}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setStep("form")}
                  className="rounded-[12px] border border-[#2A2A2A] px-4 py-2 text-xs font-medium text-[#9A9A9A] hover:text-[#F2F2F2] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={countdown > 0 || busy}
                  onClick={() => void handleConfirmEncrypted()}
                  className="rounded-[12px] bg-[#0A66F5] px-4 py-2 text-xs font-semibold text-[#F2F2F2] hover:bg-[#1E75FF] disabled:opacity-50 cursor-pointer tabular-nums"
                >
                  {busy
                    ? "Creating…"
                    : countdown > 0
                      ? `Confirm (${countdown}s)`
                      : "Create encrypted folder"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface UnlockFolderViewProps {
  folderName: string;
  encVerify: string;
  onUnlock: (passphrase: string) => void;
}

export function UnlockFolderView({
  folderName,
  encVerify,
  onUnlock,
}: UnlockFolderViewProps) {
  const [mode, setMode] = useState<"passphrase" | "recovery">("passphrase");
  const [pass, setPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [jsonText, setJsonText] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUnlockPass(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pass.length < 4) {
      setError("Enter the passphrase (at least 4 characters).");
      return;
    }
    setBusy(true);
    setError(null);
    const ok = await verifyFolderPassphrase(encVerify, pass);
    setBusy(false);
    if (!ok) {
      setError("Wrong passphrase for this folder.");
      return;
    }
    onUnlock(pass);
  }

  async function handlePickJson(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setJsonText(await file.text());
      setFileName(file.name);
      setError(null);
    } catch {
      setError("Could not read that recovery file.");
    }
  }

  async function handleUnlockRecovery(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!jsonText) {
      setError("Choose this folder's recovery .json file first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const recovered = await restoreFromRecoveryBackup(jsonText, phrase);
      const ok = await verifyFolderPassphrase(encVerify, recovered);
      if (!ok) {
        setError("That recovery kit belongs to a different folder.");
        return;
      }
      onUnlock(recovered);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock with recovery kit.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-[20px] border border-[#262626] bg-[#141414] overflow-hidden shadow-xl">
      <div className="h-[2px] w-full bg-[#0A66F5]" aria-hidden="true" />
      <div className="p-6 space-y-5">
        <div className="text-center space-y-2">
          <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-[14px] border border-[#0A66F5]/25 bg-[#0A66F5]/12 text-[#3B82F6]">
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
            </svg>
          </span>
          <h2 className="font-display font-semibold text-lg text-[#F2F2F2]">
            {folderName} is locked
          </h2>
          <p className="text-xs text-[#9A9A9A]">
            Unlock this folder with its own passphrase or recovery kit.
          </p>
        </div>

        {mode === "passphrase" ? (
          <form onSubmit={(e) => void handleUnlockPass(e)} className="space-y-3">
            <div className="flex items-center gap-2">
              <input
                type={showPass ? "text" : "password"}
                value={pass}
                onChange={(e) => {
                  setPass(e.target.value);
                  setError(null);
                }}
                placeholder="Folder passphrase"
                autoFocus
                minLength={4}
                required
                className="flex-1 min-w-0 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3.5 py-2.5 text-sm text-[#F2F2F2] placeholder:text-[#666] focus:border-[#0A66F5] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="shrink-0 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3 py-2.5 text-xs font-medium text-[#D4D4D4] hover:bg-[#1F1F1F] cursor-pointer"
              >
                {showPass ? "Hide" : "Show"}
              </button>
            </div>
            <button
              type="submit"
              disabled={busy || pass.length < 4}
              className="w-full rounded-[12px] bg-[#0A66F5] px-4 py-2.5 text-sm font-medium text-[#F2F2F2] hover:bg-[#1E75FF] disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Unlocking…" : "Unlock folder"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("recovery");
                setError(null);
              }}
              className="w-full text-center text-xs text-[#9A9A9A] hover:text-[#6BA5FF] cursor-pointer"
            >
              Forgot passphrase? Use recovery kit
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleUnlockRecovery(e)} className="space-y-3">
            <label className="block rounded-[12px] border border-dashed border-[#2F2F2F] bg-[#0B0B0B] px-3.5 py-2.5 text-xs text-[#D4D4D4] text-center cursor-pointer hover:border-[#0A66F5]/50">
              <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void handlePickJson(e)} />
              {fileName ? `Selected: ${fileName}` : "Choose folder recovery .json"}
            </label>
            <textarea
              value={phrase}
              onChange={(e) => {
                setPhrase(e.target.value);
                setError(null);
              }}
              rows={2}
              placeholder="Enter 12 recovery words"
              required
              className="w-full rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3.5 py-2 text-xs text-[#F2F2F2] placeholder:text-[#666] focus:border-[#0A66F5] focus:outline-none resize-none"
            />
            <button
              type="submit"
              disabled={busy || !jsonText || !phrase.trim()}
              className="w-full rounded-[12px] bg-[#0A66F5] px-4 py-2.5 text-sm font-medium text-[#F2F2F2] hover:bg-[#1E75FF] disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Verifying…" : "Restore & unlock"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("passphrase");
                setError(null);
              }}
              className="w-full text-center text-xs text-[#9A9A9A] hover:text-[#F2F2F2] cursor-pointer"
            >
              Back to passphrase
            </button>
          </form>
        )}

        {error ? (
          <div role="alert" className="rounded-[12px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-3.5 py-2 text-xs text-[#FF9B9B] text-center">
            {error}
          </div>
        ) : null}
      </div>
    </div>
  );
}

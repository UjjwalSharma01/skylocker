import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import type { SavedFileItem } from "./telegram/files.ts";
import { PromptModal, type PromptModalState } from "./ui/PromptModal.tsx";
import { FileIcon } from "./ui/FileIcon.tsx";
import { EmptyState } from "./ui/EmptyState.tsx";
import { DriveMenu, type DriveMenuItem } from "./ui/DriveMenu.tsx";
import { RollText } from "./ui/RollText.tsx";
import { SettingsSheet } from "./ui/SettingsSheet.tsx";

interface PersonalDriveProps {
  onLoggedOut: () => void;
}

type SortMode = "newest" | "oldest" | "name" | "largest";
type ViewMode = "list" | "grid";

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatSpeedEta(bytesDone: number, totalBytes: number, startedAt: number): string {
  const elapsedSec = (Date.now() - startedAt) / 1000;
  if (elapsedSec < 0.4 || bytesDone <= 0) return "";
  const bps = bytesDone / elapsedSec;
  if (!Number.isFinite(bps) || bps <= 0) return "";
  const etaSec = Math.round(Math.max(0, totalBytes - bytesDone) / bps);
  const eta = etaSec < 60 ? `${etaSec}s` : `${Math.floor(etaSec / 60)}m ${etaSec % 60}s`;
  return ` · ${formatSize(bps)}/s · ~${eta} left`;
}

function getPersonalPreviewKind(
  name: string,
): "image" | "video" | "audio" | "pdf" | "text" | null {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return "image";
  if (["mp4", "webm", "mov"].includes(ext)) return "video";
  if (["mp3", "wav", "ogg", "m4a", "flac"].includes(ext)) return "audio";
  if (ext === "pdf") return "pdf";
  if (["txt", "md", "json", "csv", "log"].includes(ext)) return "text";
  return null;
}

export default function PersonalDrive({ onLoggedOut }: PersonalDriveProps) {
  const [files, setFiles] = useState<SavedFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [floodWaitSec, setFloodWaitSec] = useState<number>(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [vaultPassphrase, setVaultPassphrase] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [encryptionEnabled, setEncryptionEnabled] = useState(false);
  const [modal, setModal] = useState<PromptModalState | null>(null);

  const [preview, setPreview] = useState<{
    item: SavedFileItem;
    kind: "image" | "video" | "audio" | "pdf" | "text";
    url: string | null;
    text: string | null;
    loading: boolean;
    error: string | null;
  } | null>(null);

  const [uploadState, setUploadState] = useState<{
    name: string;
    done: number;
    total: number;
    startedAt: number;
  } | null>(null);

  const [downloadState, setDownloadState] = useState<{
    name: string;
    done: number;
    total: number;
    streamedToDisk: boolean;
    startedAt: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const transferAbortRef = useRef<AbortController | null>(null);
  const dragDepthRef = useRef(0);

  const canStreamToDisk =
    typeof (window as { showSaveFilePicker?: unknown }).showSaveFilePicker === "function";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const mod = await import("./telegram/files.ts");
      const list = await mod.listSavedFiles((sec) => setFloodWaitSec(sec));
      setFiles(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read Saved Messages.");
    } finally {
      setFloodWaitSec(0);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const closePreview = useCallback(() => {
    setPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePreview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, closePreview]);

  async function openPreview(item: SavedFileItem) {
    const initialKind = item.encrypted ? "image" : getPersonalPreviewKind(item.name);
    if (!initialKind) return;
    if (item.encrypted && !vaultPassphrase) {
      setShowSettings(true);
      setError("Enter your Vault passphrase in Settings to open this encrypted file.");
      return;
    }
    setPreview({
      item,
      kind: initialKind,
      url: null,
      text: null,
      loading: true,
      error: null,
    });
    try {
      const mod = await import("./telegram/files.ts");
      const { blob, name } = await mod.fetchSavedFileBlob(item, {
        passphrase: vaultPassphrase || undefined,
        onFloodWait: (sec) => setFloodWaitSec(sec),
      });
      const resolvedKind = getPersonalPreviewKind(name) ?? initialKind;
      const displayItem = item.encrypted ? { ...item, name } : item;
      if (resolvedKind === "text") {
        const text = (await blob.text()).slice(0, 100_000);
        setPreview({
          item: displayItem,
          kind: resolvedKind,
          url: null,
          text,
          loading: false,
          error: null,
        });
      } else {
        const url = URL.createObjectURL(blob);
        setPreview({
          item: displayItem,
          kind: resolvedKind,
          url,
          text: null,
          loading: false,
          error: null,
        });
      }
    } catch (err) {
      setPreview({
        item,
        kind: initialKind,
        url: null,
        text: null,
        loading: false,
        error: err instanceof Error ? err.message : "Could not load preview.",
      });
    } finally {
      setFloodWaitSec(0);
    }
  }

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q ? files.filter((f) => f.name.toLowerCase().includes(q)) : files;
    const sorted = [...filtered];
    if (sortMode === "oldest") sorted.sort((a, b) => a.date - b.date);
    else if (sortMode === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortMode === "largest") sorted.sort((a, b) => b.size - a.size);
    else sorted.sort((a, b) => b.date - a.date);
    return sorted;
  }, [files, searchQuery, sortMode]);

  const totalBytes = useMemo(
    () => files.reduce((sum, f) => sum + f.size, 0),
    [files],
  );

  async function startUpload(file: File) {
    if (uploadState || downloadState) return;
    setError(null);
    setNotice(null);

    if (file.size <= 0) {
      setError("Empty files cannot be uploaded.");
      return;
    }

    const controller = new AbortController();
    transferAbortRef.current = controller;
    const startedAt = Date.now();
    setUploadState({ name: file.name, done: 0, total: file.size, startedAt });

    const activePassphrase = encryptionEnabled && vaultPassphrase ? vaultPassphrase : undefined;
    try {
      const mod = await import("./telegram/files.ts");
      const res = await mod.uploadSavedFile(file, {
        signal: controller.signal,
        passphrase: activePassphrase,
        onProgress: (done, total) => setUploadState({ name: file.name, done, total, startedAt }),
        onFloodWait: (sec) => setFloodWaitSec(sec),
      });
      setNotice(
        res.encrypted
          ? `Encrypted with Vault & uploaded "${file.name}".`
          : `Uploaded "${file.name}" to Saved Messages.`,
      );
      await loadFiles();
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        setNotice("Upload canceled.");
      } else {
        setError(err instanceof Error ? err.message : "Upload failed.");
      }
    } finally {
      setFloodWaitSec(0);
      transferAbortRef.current = null;
      setUploadState(null);
    }
  }

  function handleFilePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void startUpload(file);
  }

  async function handleDownload(item: SavedFileItem) {
    if (uploadState || downloadState) return;
    setError(null);
    setNotice(null);

    const controller = new AbortController();
    transferAbortRef.current = controller;
    const startedAt = Date.now();
    setDownloadState({
      name: item.name,
      done: 0,
      total: item.size,
      streamedToDisk: canStreamToDisk,
      startedAt,
    });

    try {
      const mod = await import("./telegram/files.ts");
      const res = await mod.downloadSavedFile(item, {
        signal: controller.signal,
        passphrase: vaultPassphrase || undefined,
        onProgress: (done, total, streamedToDisk) =>
          setDownloadState({ name: item.name, done, total, streamedToDisk, startedAt }),
        onFloodWait: (sec) => setFloodWaitSec(sec),
      });
      setNotice(
        res.streamedToDisk
          ? `Downloaded "${res.fileName}" straight to disk.`
          : item.encrypted
            ? `Decrypted & downloaded "${res.fileName}".`
            : `Downloaded "${res.fileName}".`,
      );
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        setNotice("Download canceled.");
      } else {
        setError(err instanceof Error ? err.message : "Download failed.");
      }
    } finally {
      setFloodWaitSec(0);
      transferAbortRef.current = null;
      setDownloadState(null);
    }
  }

  function handleDelete(item: SavedFileItem) {
    setModal({
      mode: "confirm",
      title: `Delete "${item.name}"?`,
      description: "This removes the message from your Telegram Saved Messages.",
      confirmLabel: "Delete file",
      danger: true,
      onSubmit: async () => {
        setError(null);
        setNotice(null);
        try {
          const mod = await import("./telegram/files.ts");
          await mod.deleteSavedFile(item, (sec) => setFloodWaitSec(sec));
          setNotice(`Deleted "${item.name}" from Saved Messages.`);
          await loadFiles();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not delete file.");
        } finally {
          setFloodWaitSec(0);
        }
      },
    });
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      const auth = await import("./telegram/auth.ts");
      await auth.logOutBrowser();
      onLoggedOut();
    } finally {
      setLoggingOut(false);
    }
  }

  function handleDragEnter(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current++;
    setIsDragging(true);
  }
  function handleDragOver(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
  }
  function handleDragLeave(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  }
  function handleDrop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void startUpload(file);
  }

  function buildMenuItems(item: SavedFileItem): DriveMenuItem[] {
    const items: DriveMenuItem[] = [];
    const previewKind = item.encrypted ? "encrypted" : getPersonalPreviewKind(item.name);
    if (previewKind) {
      items.push({ label: "Preview", onClick: () => void openPreview(item) });
    }
    items.push({
      label: "Download",
      onClick: () => void handleDownload(item),
      disabled: uploadState !== null || downloadState !== null,
    });
    items.push({
      label: "Delete",
      onClick: () => handleDelete(item),
      danger: true,
    });
    return items;
  }

  const uploadPct =
    uploadState && uploadState.total > 0
      ? Math.min(100, Math.round((uploadState.done / uploadState.total) * 100))
      : 0;
  const downloadPct =
    downloadState && downloadState.total > 0
      ? Math.min(100, Math.round((downloadState.done / downloadState.total) * 100))
      : 0;

  return (
    <div
      className="min-h-screen bg-[var(--color-page)] text-[var(--color-ink)] flex flex-col lg:flex-row"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag-and-drop overlay */}
      {isDragging ? (
        <div className="fixed inset-0 z-50 bg-[#0B0B0B]/75 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-[28px] border-2 border-dashed border-[#0A66F5] bg-[#161616] px-12 py-10 text-center shadow-2xl space-y-2">
            <p className="font-display font-semibold text-2xl text-[#F2F2F2]">
              Drop file to upload
            </p>
            <p className="text-xs text-[#9A9A9A]">
              Straight from your browser to Saved Messages
            </p>
          </div>
        </div>
      ) : null}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen flex-col justify-between border-r border-[var(--color-border-subtle)] bg-[var(--color-panel)]/70 p-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A66F5] text-[#F2F2F2]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
                <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
              </svg>
            </span>
            <span className="font-display font-semibold text-base tracking-tight text-[var(--color-ink)]">
              SkyLocker
            </span>
            <span className="ml-auto rounded-full bg-[#FFD59A]/15 px-2 py-0.5 text-[10px] font-medium text-[#FFD59A]">
              Telegram
            </span>
          </div>

          <nav className="space-y-1 text-sm" aria-label="Personal Drive navigation">
            <div className="w-full flex items-center justify-between rounded-[12px] px-3 py-2 font-medium bg-[#0A66F5]/18 text-[#F2F2F2]">
              <span>Saved Messages</span>
              <span className="text-xs opacity-70 tabular-nums">{files.length}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadFiles()}
              disabled={loading}
              className="w-full flex items-center justify-between rounded-[12px] px-3 py-2 font-medium text-[var(--color-muted)] hover:bg-[#222222] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
            >
              <span>Refresh</span>
            </button>
          </nav>

          {/* Vault status card */}
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="w-full rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] p-3.5 text-left space-y-1 hover:border-[#3A3A3A] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--color-ink)]">Vault</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  encryptionEnabled && vaultPassphrase
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-[#2A2A2A] text-[var(--color-muted)]"
                }`}
              >
                {encryptionEnabled && vaultPassphrase ? "ON" : "OFF"}
              </span>
            </div>
            <p className="text-[11px] text-[var(--color-muted)]">
              {encryptionEnabled && vaultPassphrase
                ? "Encrypting uploads in browser."
                : "Optional passphrase encryption."}
            </p>
          </button>
        </div>

        {/* Bottom storage + actions */}
        <div className="space-y-4 pt-4 border-t border-[var(--color-border-subtle)]">
          <div className="space-y-1 px-1">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--color-muted)]">Saved</span>
              <span className="text-[var(--color-ink)] tabular-nums">{formatSize(totalBytes)}</span>
            </div>
            <p className="text-[11px] text-[var(--color-muted)]/75">
              Stored in your Telegram
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="flex-1 rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[#222222] transition-colors cursor-pointer"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="flex-1 rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-1.5 text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[#222222] disabled:opacity-50 transition-colors cursor-pointer"
            >
              Log out
            </button>
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile header */}
        <header className="lg:hidden border-b border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0A66F5] text-[#F2F2F2]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
                <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
              </svg>
            </span>
            <span className="font-display font-semibold text-base tracking-tight truncate">
              SkyLocker
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="rounded-[10px] border border-[var(--color-border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)]"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="rounded-[10px] border border-[var(--color-border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-muted)]"
            >
              Log out
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-28">
          {/* Heading + Upload */}
          <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h1 className="font-display font-semibold text-3xl sm:text-4xl text-[var(--color-ink)]">
                Your own Telegram
              </h1>
              <p className="text-xs text-[var(--color-muted)]">
                Straight from your browser to Saved Messages. To share a file, download or forward it in Telegram.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadFiles()}
                disabled={loading}
                className="lg:hidden rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-ink)]"
              >
                Refresh
              </button>
              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                onChange={handleFilePick}
                disabled={uploadState !== null || downloadState !== null}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadState !== null || downloadState !== null}
                className="flex-1 sm:flex-none rounded-[14px] bg-[#0A66F5] px-5 py-2.5 text-sm font-medium text-[#F2F2F2] hover:bg-[#0A66F5]/90 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RollText>Upload file</RollText>
              </button>
            </div>
          </section>

          {/* Slim static gradient storage card */}
          <section className="relative rounded-[20px] border border-[var(--color-border-subtle)] bg-[#161616] overflow-hidden p-5">
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-20 pointer-events-none"
              style={{
                background:
                  "linear-gradient(120deg, #FF7DA8 0%, #FF8A2A 50%, #FFD59A 100%)",
              }}
            />
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs text-[var(--color-muted)]">Saved Messages storage</p>
                <p className="font-display font-semibold text-2xl text-[#F2F2F2] tabular-nums">
                  {formatSize(totalBytes)}{" "}
                  <span className="text-sm font-sans font-normal text-[#9A9A9A]">
                    · {files.length} {files.length === 1 ? "file" : "files"}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-[#0B0B0B]/60 border border-[#2A2A2A] px-3 py-1 text-[#F2F2F2]">
                  Browser only · Zero server storage
                </span>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="rounded-full bg-[#0B0B0B]/60 border border-[#2A2A2A] px-3 py-1 text-[#FFD59A] hover:border-[#FFD59A]/50 transition-colors cursor-pointer"
                >
                  Vault: {encryptionEnabled && vaultPassphrase ? "ON" : "OFF"}
                </button>
              </div>
            </div>
          </section>

          {!canStreamToDisk ? (
            <div className="rounded-[14px] border border-[#FFB020]/30 bg-[#FFB020]/10 px-4 py-3 text-xs text-[#FFD59A] leading-relaxed">
              <strong>Browser note:</strong> Keep this tab open and don&rsquo;t lock your screen during large uploads or downloads.
            </div>
          ) : null}

          {floodWaitSec > 0 ? (
            <div className="rounded-[14px] border border-[#FFB020]/40 bg-[#FFB020]/15 px-4 py-3 text-xs text-[#FFD59A]">
              Telegram asked to slow down — waiting <strong>{floodWaitSec}s</strong> automatically...
            </div>
          ) : null}

          {notice ? (
            <div className="rounded-[14px] border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
              {notice}
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="rounded-[14px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-4 py-3 text-sm text-[#FF9B9B]"
            >
              {error}
            </div>
          ) : null}

          {/* Search, sort, view mode */}
          <section className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[180px]">
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search files... (press /)"
                className="w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-4 py-2.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/70 focus:border-[#0A66F5] focus:outline-none transition-colors"
              />
            </div>
            <select
              aria-label="Sort files"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-3 py-2.5 text-xs font-medium text-[var(--color-ink)] focus:border-[#0A66F5] focus:outline-none"
            >
              <option value="newest" className="bg-[#161616]">Newest</option>
              <option value="oldest" className="bg-[#161616]">Oldest</option>
              <option value="name" className="bg-[#161616]">Name A–Z</option>
              <option value="largest" className="bg-[#161616]">Largest</option>
            </select>
            <div className="inline-flex rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] p-1">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`rounded-[10px] px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  viewMode === "list"
                    ? "bg-[#2A2A2A] text-[#F2F2F2]"
                    : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`rounded-[10px] px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  viewMode === "grid"
                    ? "bg-[#2A2A2A] text-[#F2F2F2]"
                    : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                Grid
              </button>
            </div>
          </section>

          {/* Files */}
          {loading ? (
            <div className="rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] p-12 text-center text-sm text-[var(--color-muted)]">
              Reading your files from Saved Messages...
            </div>
          ) : visibleFiles.length === 0 ? (
            <EmptyState
              title={searchQuery.trim() ? "No files match your search" : "No files here yet"}
              actionLabel={!searchQuery.trim() ? "Upload file" : undefined}
              onAction={!searchQuery.trim() ? () => fileInputRef.current?.click() : undefined}
            />
          ) : viewMode === "grid" ? (
            <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleFiles.map((item) => {
                const previewKind = item.encrypted
                  ? "encrypted"
                  : getPersonalPreviewKind(item.name);
                return (
                  <div
                    key={item.id}
                    className="rounded-[20px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <div className="h-28 bg-[#0B0B0B]/60 flex items-center justify-center">
                      <FileIcon name={item.name} size="lg" />
                    </div>
                    <div className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          {previewKind ? (
                            <button
                              type="button"
                              onClick={() => void openPreview(item)}
                              className="font-medium text-sm text-[var(--color-ink)] hover:text-[#CFC6FF] truncate block max-w-full text-left cursor-pointer"
                              title={item.name}
                            >
                              {item.name}
                            </button>
                          ) : (
                            <p className="font-medium text-sm text-[var(--color-ink)] truncate" title={item.name}>
                              {item.name}
                            </p>
                          )}
                          <p className="text-xs text-[var(--color-muted)] tabular-nums mt-0.5">
                            {formatSize(item.size)} · {new Date(item.date).toLocaleDateString()}
                            {item.encrypted ? " · Vault" : ""}
                          </p>
                        </div>
                        <DriveMenu items={buildMenuItems(item)} label={`More actions for ${item.name}`} />
                      </div>
                      <div className="flex items-center gap-2">
                        {previewKind ? (
                          <button
                            type="button"
                            onClick={() => void openPreview(item)}
                            className="flex-1 rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[#242424] cursor-pointer"
                          >
                            Preview
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={uploadState !== null || downloadState !== null}
                          onClick={() => void handleDownload(item)}
                          className="flex-1 rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[#242424] disabled:opacity-50 cursor-pointer"
                        >
                          Download
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          ) : (
            <section className="rounded-[20px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border-subtle)] text-xs font-medium text-[var(--color-muted)]">
                      <th className="px-4 py-3">Name</th>
                      <th className="px-3 py-3 whitespace-nowrap">Size</th>
                      <th className="px-3 py-3 whitespace-nowrap hidden sm:table-cell">Saved</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {visibleFiles.map((item) => {
                      const previewKind = item.encrypted
                        ? "encrypted"
                        : getPersonalPreviewKind(item.name);
                      return (
                        <tr key={item.id} className="hover:bg-[#1E1E1E] transition-colors">
                          <td className="px-4 py-3 max-w-[200px] sm:max-w-[340px]">
                            <div className="flex items-center gap-3 min-w-0">
                              <FileIcon name={item.name} size="sm" showExt />
                              <div className="min-w-0">
                                {previewKind ? (
                                  <button
                                    type="button"
                                    onClick={() => void openPreview(item)}
                                    className="font-medium text-[var(--color-ink)] hover:text-[#CFC6FF] truncate block max-w-full text-left cursor-pointer"
                                    title={item.name}
                                  >
                                    {item.name}
                                  </button>
                                ) : (
                                  <span className="font-medium text-[var(--color-ink)] truncate block" title={item.name}>
                                    {item.name}
                                  </span>
                                )}
                                {item.encrypted ? (
                                  <span className="inline-block mt-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                                    Vault
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-[var(--color-muted)] whitespace-nowrap tabular-nums text-xs">
                            {formatSize(item.size)}
                          </td>
                          <td className="px-3 py-3 text-[var(--color-muted)] whitespace-nowrap hidden sm:table-cell text-xs">
                            {new Date(item.date).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {previewKind ? (
                                <button
                                  type="button"
                                  onClick={() => void openPreview(item)}
                                  className="hidden sm:inline-flex rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[#242424] cursor-pointer"
                                >
                                  Preview
                                </button>
                              ) : null}
                              <button
                                type="button"
                                disabled={uploadState !== null || downloadState !== null}
                                onClick={() => void handleDownload(item)}
                                className="hidden sm:inline-flex rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[#242424] disabled:opacity-50 cursor-pointer"
                              >
                                Download
                              </button>
                              <DriveMenu items={buildMenuItems(item)} label={`More actions for ${item.name}`} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <p className="text-center text-xs text-[var(--color-muted)]">
            Uses the Telegram API. Not affiliated with Telegram.
          </p>
        </main>
      </div>

      {/* Progress dock at bottom-right */}
      {uploadState || downloadState ? (
        <div className="fixed bottom-4 right-4 z-40 w-[min(360px,calc(100vw-2rem))] space-y-2.5">
          {uploadState ? (
            <section className="rounded-[18px] border border-[var(--color-border-subtle)] bg-[#161616] p-4 shadow-2xl space-y-2.5 sl-slide-in">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileIcon name={uploadState.name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#F2F2F2] truncate">{uploadState.name}</p>
                    <p className="text-[11px] text-[#9A9A9A] truncate">
                      Uploading {uploadPct}%{formatSpeedEta(uploadState.done, uploadState.total, uploadState.startedAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => transferAbortRef.current?.abort()}
                  className="rounded-lg border border-[var(--color-border-subtle)] px-2.5 py-1 text-[11px] text-[#9A9A9A] hover:text-[#F2F2F2] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#2A2A2A] overflow-hidden">
                <div className="h-full bg-[#0A66F5] transition-all" style={{ width: `${uploadPct}%` }} />
              </div>
            </section>
          ) : null}

          {downloadState ? (
            <section className="rounded-[18px] border border-[var(--color-border-subtle)] bg-[#161616] p-4 shadow-2xl space-y-2.5 sl-slide-in">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileIcon name={downloadState.name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#F2F2F2] truncate">{downloadState.name}</p>
                    <p className="text-[11px] text-[#9A9A9A] truncate">
                      Downloading {downloadPct}%{formatSpeedEta(downloadState.done, downloadState.total, downloadState.startedAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => transferAbortRef.current?.abort()}
                  className="rounded-lg border border-[var(--color-border-subtle)] px-2.5 py-1 text-[11px] text-[#9A9A9A] hover:text-[#F2F2F2] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#2A2A2A] overflow-hidden">
                <div className="h-full bg-[#CFC6FF] transition-all" style={{ width: `${downloadPct}%` }} />
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* Settings side sheet */}
      {showSettings ? (
        <SettingsSheet
          onClose={() => setShowSettings(false)}
          storageLabel={`${formatSize(totalBytes)} across ${files.length} ${files.length === 1 ? "file" : "files"}`}
          storageDetail="Stored in your Telegram Saved Messages."
          onSignOut={() => void handleLogout()}
          signingOut={loggingOut}
          vault={{
            enabled: encryptionEnabled,
            onToggle: setEncryptionEnabled,
            passphrase: vaultPassphrase,
            onPassphraseChange: setVaultPassphrase,
          }}
        />
      ) : null}

      {/* Dark Preview Modal */}
      {preview ? (
        <div
          className="fixed inset-0 z-50 bg-[#0B0B0B]/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={closePreview}
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${preview.item.name}`}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] rounded-[24px] border border-[var(--color-border-subtle)] bg-[#161616] shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[var(--color-border-subtle)] flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#F2F2F2] truncate">
                {preview.item.name}
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = preview.item;
                    closePreview();
                    void handleDownload(target);
                  }}
                  className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-3 py-1.5 text-xs font-medium text-[#F2F2F2] hover:bg-[#242424] cursor-pointer"
                >
                  Download
                </button>
                <button
                  type="button"
                  onClick={closePreview}
                  className="rounded-[10px] bg-[#F2F2F2] px-3 py-1.5 text-xs font-medium text-[#0B0B0B] hover:bg-[#CFC6FF] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#0B0B0B] flex items-center justify-center p-4 min-h-[260px]">
              {preview.loading ? (
                <p className="text-sm text-[#9A9A9A]">Loading preview...</p>
              ) : preview.error ? (
                <p className="text-sm text-[#FF9B9B]">{preview.error}</p>
              ) : preview.kind === "image" && preview.url ? (
                <img
                  src={preview.url}
                  alt={preview.item.name}
                  className="max-w-full max-h-[72vh] object-contain rounded-[12px]"
                />
              ) : preview.kind === "video" && preview.url ? (
                <video
                  src={preview.url}
                  controls
                  playsInline
                  className="w-full max-h-[72vh] rounded-[12px] bg-black"
                />
              ) : preview.kind === "audio" && preview.url ? (
                <audio src={preview.url} controls className="w-full max-w-md" />
              ) : preview.kind === "pdf" && preview.url ? (
                <iframe
                  src={preview.url}
                  title={preview.item.name}
                  className="w-full h-[72vh] bg-white rounded-[12px]"
                />
              ) : preview.kind === "text" && preview.text !== null ? (
                <div className="w-full h-[70vh] overflow-auto rounded-[12px] bg-[#161616] border border-[#2A2A2A] p-4 text-xs font-mono text-[#F2F2F2] whitespace-pre-wrap">
                  {preview.text}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {modal ? <PromptModal state={modal} onClose={() => setModal(null)} /> : null}
    </div>
  );
}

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

interface PersonalDriveProps {
  onLoggedOut: () => void;
}

type SortMode = "newest" | "oldest" | "name" | "largest";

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
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [floodWaitSec, setFloodWaitSec] = useState<number>(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [vaultPassphrase, setVaultPassphrase] = useState("");
  const [showVaultKey, setShowVaultKey] = useState(false);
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
  const transferAbortRef = useRef<AbortController | null>(null);
  const dragDepthRef = useRef(0);

  const canStreamToDisk =
    typeof (window as { showSaveFilePicker?: unknown }).showSaveFilePicker === "function";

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
      setError("Enter your Vault passphrase above to preview this encrypted file.");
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
          ? `Encrypted (AES-256-GCM) & uploaded "${file.name}" to Saved Messages.`
          : `Uploaded "${file.name}" to your Saved Messages (#skylocker).`,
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
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void startUpload(file);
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
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragging ? (
        <div className="fixed inset-0 z-50 bg-sky-900/30 backdrop-blur-[1px] flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-2xl border-2 border-dashed border-sky-500 bg-white px-10 py-8 text-center shadow-lg">
            <p className="text-lg font-semibold text-slate-950">Drop file to save in Saved Messages</p>
            <p className="text-xs text-slate-600 mt-1">
              Uploads straight from your browser · tagged #skylocker
            </p>
          </div>
        </div>
      ) : null}

      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="font-semibold tracking-tight text-lg text-slate-950">
              SkyLocker
            </span>
            <span className="rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-medium text-sky-800">
              Personal · Saved Messages
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                encryptionEnabled && vaultPassphrase
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {encryptionEnabled && vaultPassphrase ? "Settings · E2EE ON" : "Settings"}
            </button>
            <button
              type="button"
              onClick={() => void loadFiles()}
              disabled={loading}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              {loggingOut ? "Logging out..." : "Log out"}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 py-8 space-y-5">
        {!canStreamToDisk ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 leading-relaxed">
            <strong>Mobile / browser note:</strong> This browser cannot stream
            downloads straight to disk (desktop Chrome/Edge/Brave can). Large
            downloads are held in memory until finished — please{" "}
            <strong>keep this tab open and don&rsquo;t lock your screen</strong>{" "}
            during big uploads or downloads.
          </div>
        ) : null}

        <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-slate-950">
              Your Saved Messages (<code className="font-mono text-sm">#skylocker</code>)
            </h1>
            <p className="text-xs text-slate-600">
              {files.length} file(s) · {formatSize(totalBytes)} · Zero server
              storage. To share a file, download it or forward it in Telegram.
            </p>
          </div>
          <div className="shrink-0">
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
              className="w-full sm:w-auto rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              Upload file
            </button>
          </div>
        </section>

        {floodWaitSec > 0 ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
            Telegram asked to slow down — waiting <strong>{floodWaitSec}s</strong> automatically...
          </div>
        ) : null}

        {uploadState ? (
          <section className="rounded-xl border border-sky-200 bg-sky-50 p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-sky-950 truncate">
                  Uploading {uploadState.name}
                </p>
                <p className="text-xs text-sky-800">
                  {formatSize(uploadState.done)} / {formatSize(uploadState.total)} ({uploadPct}%)
                  {formatSpeedEta(uploadState.done, uploadState.total, uploadState.startedAt)}
                  {" · Keep this tab open"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => transferAbortRef.current?.abort()}
                className="rounded-lg border border-sky-300 bg-white px-3 py-1 text-xs font-medium text-sky-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <div className="h-2 w-full rounded-full bg-sky-100 overflow-hidden">
              <div className="h-full bg-sky-600 transition-all" style={{ width: `${uploadPct}%` }} />
            </div>
          </section>
        ) : null}

        {downloadState ? (
          <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-indigo-950 truncate">
                  Downloading {downloadState.name}
                </p>
                <p className="text-xs text-indigo-800">
                  {formatSize(downloadState.done)} / {formatSize(downloadState.total)} ({downloadPct}%)
                  {formatSpeedEta(downloadState.done, downloadState.total, downloadState.startedAt)}
                  {downloadState.streamedToDisk
                    ? " · streaming to disk"
                    : " · in memory (keep tab open)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => transferAbortRef.current?.abort()}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-1 text-xs font-medium text-indigo-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <div className="h-2 w-full rounded-full bg-indigo-100 overflow-hidden">
              <div className="h-full bg-indigo-600 transition-all" style={{ width: `${downloadPct}%` }} />
            </div>
          </section>
        ) : null}

        {notice ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {notice}
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        ) : null}

        <section className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Saved Messages files..."
            className="flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
          <select
            aria-label="Sort files"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="name">Name A–Z</option>
            <option value="largest">Largest</option>
          </select>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Reading #skylocker files from Saved Messages...
            </div>
          ) : visibleFiles.length === 0 ? (
            <div className="p-8 text-center space-y-1">
              <p className="text-sm font-medium text-slate-800">
                No #skylocker files yet
              </p>
              <p className="text-xs text-slate-500">
                Upload a file above — it goes directly to your Telegram Saved Messages.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3 whitespace-nowrap">Size</th>
                    <th className="px-4 py-3 whitespace-nowrap hidden sm:table-cell">Saved</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleFiles.map((item) => {
                    const previewKind = item.encrypted
                      ? "encrypted"
                      : getPersonalPreviewKind(item.name);
                    return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900 max-w-[200px] sm:max-w-[340px] truncate">
                        {previewKind ? (
                          <button
                            type="button"
                            onClick={() => void openPreview(item)}
                            className="hover:text-sky-700 truncate max-w-full text-left cursor-pointer"
                            title={item.name}
                          >
                            {item.name}
                          </button>
                        ) : (
                          item.name
                        )}
                        {item.encrypted ? (
                          <span className="ml-2 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                            E2EE
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatSize(item.size)}
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap hidden sm:table-cell">
                        {new Date(item.date).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        {previewKind ? (
                          <button
                            type="button"
                            onClick={() => void openPreview(item)}
                            className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-900 hover:bg-sky-100 cursor-pointer"
                          >
                            Preview
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={uploadState !== null || downloadState !== null}
                          onClick={() => void handleDownload(item)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                        >
                          Download
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-5 py-4 text-xs text-slate-500">
          SkyLocker uses the Telegram API and is not affiliated with Telegram. Personal mode stores your session in this browser only.
        </div>
      </footer>

      {showSettings ? (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowSettings(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Personal Drive Settings"
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-950">Settings</h2>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Done
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    End-to-end encryption (AES-256-GCM)
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Encrypts both file names and file bytes inside your browser before
                    uploading to Saved Messages. Not even Telegram can read them.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={encryptionEnabled}
                  onChange={(e) => setEncryptionEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0"
                />
              </label>

              {encryptionEnabled ? (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <label
                    htmlFor="settings-vault-pass"
                    className="block text-xs font-medium text-slate-800"
                  >
                    Vault passphrase (kept in memory only)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="settings-vault-pass"
                      type={showVaultKey ? "text" : "password"}
                      value={vaultPassphrase}
                      onChange={(e) => setVaultPassphrase(e.target.value)}
                      placeholder="Enter passphrase"
                      autoComplete="off"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowVaultKey((v) => !v)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {showVaultKey ? "Hide" : "Show"}
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    <strong>Warning:</strong> Never stored on any server or in{" "}
                    <code className="font-mono">localStorage</code>. If you forget it,
                    encrypted <code className="font-mono">#e2ee</code> files cannot be recovered.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 pt-2 border-t border-slate-200">
                  <label
                    htmlFor="settings-decrypt-pass"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Passphrase for older encrypted (<code className="font-mono">#e2ee</code>) files
                  </label>
                  <input
                    id="settings-decrypt-pass"
                    type={showVaultKey ? "text" : "password"}
                    value={vaultPassphrase}
                    onChange={(e) => setVaultPassphrase(e.target.value)}
                    placeholder="Only needed to open #e2ee files"
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {preview ? (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={closePreview}
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${preview.item.name}`}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-white shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-950 truncate">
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
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  Download
                </button>
                <button
                  type="button"
                  onClick={closePreview}
                  className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-950 flex items-center justify-center p-4 min-h-[260px]">
              {preview.loading ? (
                <p className="text-sm text-slate-300">Loading preview from Saved Messages...</p>
              ) : preview.error ? (
                <p className="text-sm text-red-300">{preview.error}</p>
              ) : preview.kind === "image" && preview.url ? (
                <img
                  src={preview.url}
                  alt={preview.item.name}
                  className="max-w-full max-h-[72vh] object-contain rounded"
                />
              ) : preview.kind === "video" && preview.url ? (
                <video
                  src={preview.url}
                  controls
                  playsInline
                  className="w-full max-h-[72vh] rounded bg-black"
                />
              ) : preview.kind === "audio" && preview.url ? (
                <audio src={preview.url} controls className="w-full max-w-md" />
              ) : preview.kind === "pdf" && preview.url ? (
                <iframe
                  src={preview.url}
                  title={preview.item.name}
                  className="w-full h-[72vh] bg-white rounded"
                />
              ) : preview.kind === "text" && preview.text !== null ? (
                <div className="w-full h-[70vh] overflow-auto rounded bg-white p-4 text-xs font-mono text-slate-900 whitespace-pre-wrap">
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

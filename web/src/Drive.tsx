import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  cancelUpload,
  createFolder,
  createShareLink,
  deleteFile,
  deleteFolder,
  downloadFileWithProgress,
  fetchActivity,
  fetchFiles,
  fetchFileShares,
  fetchFolders,
  fetchPendingUploads,
  moveFile,
  renameFile,
  renameFolder,
  restoreFile,
  revokeShareLink,
  trashFile,
  uploadFileResumable,
  type ActivityItem,
  type CreatedShare,
  type FileItem,
  type FolderItem,
  type PendingUploadItem,
  type ShareSummary,
  type UploadStage,
  type UserProfile,
} from "./api.ts";
import PreviewModal, { getPreviewKind } from "./PreviewModal.tsx";

interface DriveProps {
  user: UserProfile;
  onLogout: () => Promise<void>;
  onOpenAdmin?: () => void;
  loggingOut: boolean;
}

type FolderFilter = "all" | "root" | "trash" | number;
type SortMode = "newest" | "oldest" | "name" | "largest";
type ViewMode = "list" | "grid";

interface UploadState {
  file: File;
  uploadId: string;
  stage: UploadStage;
  uploadedBytes: number;
  tgUploadedBytes: number;
  totalBytes: number;
  startedAt: number;
  tgStartedAt: number | null;
}

function classifyCategory(file: FileItem): string {
  const mime = (file.mimeType || "").toLowerCase();
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (mime.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "heic", "svg"].includes(ext)) return "Images";
  if (mime.startsWith("video/") || ["mp4", "webm", "mkv", "mov", "avi"].includes(ext)) return "Videos";
  if (mime.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "flac"].includes(ext)) return "Audio";
  if (mime === "application/pdf" || ["pdf", "doc", "docx", "txt", "md", "csv", "xlsx", "pptx"].includes(ext)) return "Documents";
  if (mime === "application/zip" || ["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "Archives";
  return "Other";
}

function formatSpeedEta(bytesDone: number, totalBytes: number, startedAt: number | null): string {
  if (!startedAt || bytesDone <= 0) return "";
  const elapsedSec = (Date.now() - startedAt) / 1000;
  if (elapsedSec < 0.4) return "";
  const bps = bytesDone / elapsedSec;
  if (!Number.isFinite(bps) || bps <= 0) return "";
  const speed = `${formatSize(bps)}/s`;
  const remaining = Math.max(0, totalBytes - bytesDone);
  const etaSec = Math.round(remaining / bps);
  if (!Number.isFinite(etaSec) || remaining <= 0) return ` · ${speed}`;
  const eta = etaSec < 60 ? `${etaSec}s` : `${Math.floor(etaSec / 60)}m ${etaSec % 60}s`;
  return ` · ${speed} · ~${eta} left`;
}

interface DownloadState {
  file: FileItem;
  downloadedBytes: number;
  totalBytes: number;
  streamedToDisk: boolean;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString();
}

export default function Drive({ user, onLogout, onOpenAdmin, loggingOut }: DriveProps) {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<FolderFilter>("all");
  const [files, setFiles] = useState<FileItem[]>([]);
  const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
  const [savedBytes, setSavedBytes] = useState(0);
  const [trashBytes, setTrashBytes] = useState(0);
  const [pendingBytes, setPendingBytes] = useState(0);
  const [fileCount, setFileCount] = useState(0);
  const [trashCount, setTrashCount] = useState(0);
  const [quotaBytes, setQuotaBytes] = useState(user.quotaBytes);
  const [maxFileSize, setMaxFileSize] = useState(2 * 1024 * 1024 * 1024);

  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [isDragging, setIsDragging] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [showActivity, setShowActivity] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [download, setDownload] = useState<DownloadState | null>(null);

  const [shareTarget, setShareTarget] = useState<FileItem | null>(null);
  const [shareExpiresHours, setShareExpiresHours] = useState("24");
  const [shareMaxDownloads, setShareMaxDownloads] = useState("");
  const [sharePassword, setSharePassword] = useState("");
  const [createdShare, setCreatedShare] = useState<CreatedShare | null>(null);
  const [fileShares, setFileShares] = useState<ShareSummary[]>([]);
  const [shareBusy, setShareBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const dragDepthRef = useRef(0);

  const refresh = useCallback(async (filter: FolderFilter) => {
    try {
      const [fileData, folderData, pendingData, activityData] = await Promise.all([
        fetchFiles(filter),
        fetchFolders(),
        fetchPendingUploads().catch(() => [] as PendingUploadItem[]),
        fetchActivity().catch(() => [] as ActivityItem[]),
      ]);
      setFiles(fileData.files);
      setSelectedIds([]);
      setPendingUploads(pendingData);
      setActivity(activityData);
      setSavedBytes(
        Number.isFinite(fileData.savedBytes)
          ? fileData.savedBytes
          : Number.isFinite(fileData.usedBytes)
            ? fileData.usedBytes
            : 0,
      );
      setTrashBytes(Number.isFinite(fileData.trashBytes) ? fileData.trashBytes : 0);
      setPendingBytes(Number.isFinite(fileData.pendingBytes) ? fileData.pendingBytes : 0);
      setFileCount(Number.isFinite(fileData.fileCount) ? fileData.fileCount : 0);
      setTrashCount(Number.isFinite(fileData.trashCount) ? fileData.trashCount : 0);
      setQuotaBytes(
        Number.isFinite(fileData.quotaBytes) ? fileData.quotaBytes : user.quotaBytes,
      );
      setMaxFileSize(
        Number.isFinite(fileData.maxFileSize)
          ? fileData.maxFileSize
          : 2 * 1024 * 1024 * 1024,
      );
      setFolders(folderData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your files.");
    } finally {
      setLoading(false);
    }
  }, [user.quotaBytes]);

  useEffect(() => {
    void refresh(selectedFolder);
  }, [refresh, selectedFolder]);

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? files.filter((f) => f.name.toLowerCase().includes(q))
      : files;
    const sorted = [...filtered];
    if (sortMode === "oldest") {
      sorted.sort((a, b) => a.createdAt - b.createdAt);
    } else if (sortMode === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortMode === "largest") {
      sorted.sort((a, b) => b.size - a.size);
    } else {
      sorted.sort((a, b) => b.createdAt - a.createdAt);
    }
    return sorted;
  }, [files, searchQuery, sortMode]);

  async function startUploadFile(file: File) {
    if (upload) {
      setError("Wait for the current upload to finish before starting another.");
      return;
    }
    setError(null);
    setNotice(null);

    if (file.size <= 0) {
      setError("Empty files cannot be uploaded.");
      return;
    }
    if (file.size > maxFileSize) {
      setError(`File is larger than the ${formatSize(maxFileSize)} limit.`);
      return;
    }

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    const targetFolderId = typeof selectedFolder === "number" ? selectedFolder : null;

    const now = Date.now();
    setUpload({
      file,
      uploadId: "",
      stage: "uploading",
      uploadedBytes: 0,
      tgUploadedBytes: 0,
      totalBytes: file.size,
      startedAt: now,
      tgStartedAt: null,
    });

    try {
      await uploadFileResumable(file, {
        folderId: targetFolderId,
        signal: controller.signal,
        onProgress: (info) => {
          setUpload((prev) => ({
            file,
            uploadId: info.uploadId,
            stage: info.stage,
            uploadedBytes: info.uploadedBytes,
            tgUploadedBytes: info.tgUploadedBytes,
            totalBytes: info.totalBytes,
            startedAt: prev?.startedAt ?? now,
            tgStartedAt:
              info.stage === "uploading_main"
                ? prev?.tgStartedAt ?? Date.now()
                : prev?.tgStartedAt ?? null,
          }));
        },
      });
      setNotice(`Uploaded "${file.name}" and saved a backup copy.`);
      await refresh(selectedFolder);
    } catch (err) {
      if (controller.signal.aborted) {
        setNotice("Upload canceled.");
      } else {
        setError(
          err instanceof Error ? err.message : "Upload failed. Please try again.",
        );
      }
      await refresh(selectedFolder);
    } finally {
      uploadAbortRef.current = null;
      setUpload(null);
    }
  }

  function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void startUploadFile(file);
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
    if (!file) return;
    if (selectedFolder === "trash") {
      setError("Switch out of Trash before uploading a file.");
      return;
    }
    void startUploadFile(file);
  }

  async function handleCreateFolder() {
    const name = window.prompt("New folder name:");
    if (!name || !name.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const created = await createFolder(name.trim());
      setNotice(`Folder "${created.name}" created.`);
      setSelectedFolder(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create folder.");
    }
  }

  async function handleRenameFolder(folder: FolderItem) {
    const name = window.prompt("Rename folder:", folder.name);
    if (!name || !name.trim() || name.trim() === folder.name) return;
    setError(null);
    setNotice(null);
    try {
      await renameFolder(folder.id, name.trim());
      setNotice(`Renamed folder to "${name.trim()}".`);
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename folder.");
    }
  }

  async function handleDeleteFolder(folder: FolderItem) {
    const ok = window.confirm(
      `Delete folder "${folder.name}"?\n\nYour files inside it will NOT be deleted — they will move to "No folder".`,
    );
    if (!ok) return;
    setError(null);
    setNotice(null);
    try {
      await deleteFolder(folder.id);
      setNotice(`Deleted folder "${folder.name}". Files were moved to "No folder".`);
      setSelectedFolder("all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete folder.");
    }
  }

  async function handleRenameFile(file: FileItem) {
    const nextName = window.prompt("Rename file (metadata only — instant):", file.name);
    if (!nextName || !nextName.trim() || nextName.trim() === file.name) return;
    setError(null);
    setNotice(null);
    setBusyId(file.id);
    try {
      await renameFile(file.id, nextName.trim());
      setNotice(`Renamed file to "${nextName.trim()}".`);
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename file.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMoveFile(file: FileItem, targetValue: string) {
    const folderId = targetValue === "" ? null : Number(targetValue);
    setError(null);
    setNotice(null);
    setBusyId(file.id);
    try {
      await moveFile(file.id, folderId);
      setNotice(`Moved "${file.name}".`);
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move file.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleTrashFile(file: FileItem) {
    setError(null);
    setNotice(null);
    setBusyId(file.id);
    try {
      await trashFile(file.id);
      setNotice(`Moved "${file.name}" to Trash. Active share links were revoked.`);
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move file to Trash.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestoreFile(file: FileItem) {
    setError(null);
    setNotice(null);
    setBusyId(file.id);
    try {
      await restoreFile(file.id);
      setNotice(`Restored "${file.name}" from Trash.`);
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore file.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteFileForever(file: FileItem) {
    const ok = window.confirm(
      `Delete "${file.name}" permanently?\n\nThis removes the file from BOTH Telegram channels and cannot be undone.`,
    );
    if (!ok) return;
    setError(null);
    setNotice(null);
    setBusyId(file.id);
    try {
      await deleteFile(file.id);
      setNotice(`Deleted "${file.name}" permanently from both Telegram channels.`);
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete file.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownloadFile(file: FileItem) {
    if (download) return;
    setError(null);
    setNotice(null);
    const controller = new AbortController();
    downloadAbortRef.current = controller;

    setDownload({
      file,
      downloadedBytes: 0,
      totalBytes: file.size,
      streamedToDisk:
        typeof (window as { showSaveFilePicker?: unknown }).showSaveFilePicker === "function",
    });

    try {
      const result = await downloadFileWithProgress(file, {
        signal: controller.signal,
        onProgress: (info) => {
          setDownload({
            file,
            downloadedBytes: info.downloadedBytes,
            totalBytes: info.totalBytes,
            streamedToDisk: info.streamedToDisk,
          });
        },
      });
      setNotice(
        result.streamedToDisk
          ? `Downloaded "${file.name}" directly to disk.`
          : `Downloaded "${file.name}".`,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setNotice("Download canceled.");
      } else {
        setError(err instanceof Error ? err.message : "Could not download file.");
      }
    } finally {
      downloadAbortRef.current = null;
      setDownload(null);
    }
  }

  async function openSharePanel(file: FileItem) {
    setShareTarget(file);
    setCreatedShare(null);
    setSharePassword("");
    setError(null);
    setShareBusy(true);
    try {
      const list = await fetchFileShares(file.id);
      setFileShares(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load share links.");
    } finally {
      setShareBusy(false);
    }
  }

  async function handleCreateShare() {
    if (!shareTarget) return;
    setShareBusy(true);
    setError(null);
    try {
      const created = await createShareLink(shareTarget.id, {
        expiresHours: Number(shareExpiresHours) || 24,
        maxDownloads: shareMaxDownloads.trim() ? Number(shareMaxDownloads) : null,
        password: sharePassword || undefined,
      });
      setCreatedShare(created);
      setSharePassword("");
      const list = await fetchFileShares(shareTarget.id);
      setFileShares(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create share link.");
    } finally {
      setShareBusy(false);
    }
  }

  async function handleRevokeShare(prefix: string) {
    if (!shareTarget) return;
    setShareBusy(true);
    setError(null);
    try {
      await revokeShareLink(shareTarget.id, prefix);
      const list = await fetchFileShares(shareTarget.id);
      setFileShares(list);
      setNotice("Share link revoked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke share link.");
    } finally {
      setShareBusy(false);
    }
  }

  async function handleDiscardPending(item: PendingUploadItem) {
    setError(null);
    setNotice(null);
    try {
      await cancelUpload(item.id);
      setNotice(`Removed incomplete upload "${item.name}". Quota freed.`);
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not discard upload.");
    }
  }

  function toggleSelected(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleBulkMove(targetValue: string) {
    if (selectedIds.length === 0) return;
    const folderId = targetValue === "__root__" ? null : Number(targetValue);
    setError(null);
    setNotice(null);
    setBusyId(-1);
    try {
      await Promise.all(selectedIds.map((id) => moveFile(id, folderId)));
      setNotice(`Moved ${selectedIds.length} file(s).`);
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move selected files.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleBulkAction() {
    if (selectedIds.length === 0) return;
    setError(null);
    setNotice(null);
    setBusyId(-1);
    try {
      if (isTrashView) {
        await Promise.all(selectedIds.map((id) => restoreFile(id)));
        setNotice(`Restored ${selectedIds.length} file(s).`);
      } else {
        await Promise.all(selectedIds.map((id) => trashFile(id)));
        setNotice(`Moved ${selectedIds.length} file(s) to Trash.`);
      }
      await refresh(selectedFolder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk action failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelUpload() {
    const current = upload;
    uploadAbortRef.current?.abort();
    if (current?.uploadId && current.stage === "uploading") {
      await cancelUpload(current.uploadId, current.file);
    }
    setUpload(null);
    await refresh(selectedFolder);
  }

  const categoryStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of files) {
      const cat = classifyCategory(f);
      map.set(cat, (map.get(cat) ?? 0) + f.size);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [files]);

  const activeFolder =
    typeof selectedFolder === "number"
      ? folders.find((f) => f.id === selectedFolder) ?? null
      : null;

  const isTrashView = selectedFolder === "trash";
  const totalUsed = savedBytes + trashBytes + pendingBytes;
  const savedPct = quotaBytes > 0 ? Math.min(100, (savedBytes / quotaBytes) * 100) : 0;
  const trashPct =
    quotaBytes > 0 ? Math.min(100 - savedPct, (trashBytes / quotaBytes) * 100) : 0;
  const pendingPct =
    quotaBytes > 0
      ? Math.min(100 - savedPct - trashPct, (pendingBytes / quotaBytes) * 100)
      : 0;

  const serverUploadPct =
    upload && upload.totalBytes > 0
      ? Math.min(100, Math.round((upload.uploadedBytes / upload.totalBytes) * 100))
      : 0;
  const tgUploadPct =
    upload && upload.totalBytes > 0
      ? Math.min(100, Math.round((upload.tgUploadedBytes / upload.totalBytes) * 100))
      : 0;

  const downloadPct =
    download && download.totalBytes > 0
      ? Math.min(100, Math.round((download.downloadedBytes / download.totalBytes) * 100))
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
            <p className="text-lg font-semibold text-slate-950">Drop file to upload</p>
            <p className="text-xs text-slate-600 mt-1">
              Max {formatSize(maxFileSize)} · saved to Telegram + backup channel
            </p>
          </div>
        </div>
      ) : null}

      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <span className="font-semibold tracking-tight text-lg text-slate-950">
            SkyLocker
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs sm:text-sm text-slate-600 truncate max-w-[140px] sm:max-w-none">
              {user.email}
            </span>
            <span className="hidden sm:inline-block rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 capitalize">
              {user.role}
            </span>
            {user.role === "owner" && onOpenAdmin ? (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Admin
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void onLogout()}
              disabled={loggingOut}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 py-8 space-y-5">
        {/* Storage dashboard */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1 className="text-lg font-semibold text-slate-950">
                  {isTrashView
                    ? "Trash"
                    : activeFolder
                      ? activeFolder.name
                      : selectedFolder === "root"
                        ? "No folder"
                        : "All files"}
                </h1>
                <span className="text-xs text-slate-600">
                  {formatSize(totalUsed)} / {formatSize(quotaBytes)} used
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                <div className="h-full bg-sky-600 transition-all" style={{ width: `${savedPct}%` }} />
                {trashBytes > 0 ? (
                  <div className="h-full bg-rose-400 transition-all" style={{ width: `${trashPct}%` }} />
                ) : null}
                {pendingBytes > 0 ? (
                  <div className="h-full bg-amber-400 transition-all" style={{ width: `${pendingPct}%` }} />
                ) : null}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span>
                  <strong className="text-slate-700">{fileCount}</strong> saved ({formatSize(savedBytes)})
                </span>
                {trashCount > 0 ? (
                  <span>
                    <strong className="text-rose-700">{trashCount}</strong> in Trash ({formatSize(trashBytes)})
                  </span>
                ) : null}
                {pendingBytes > 0 ? (
                  <span>
                    <strong className="text-amber-700">{formatSize(pendingBytes)}</strong> pending
                  </span>
                ) : null}
                <span>
                  <strong className="text-slate-700">{formatSize(Math.max(0, quotaBytes - totalUsed))}</strong> free
                </span>
              </div>
              {!isTrashView && categoryStats.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {categoryStats.map(([label, bytes]) => (
                    <span
                      key={label}
                      className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600"
                    >
                      {label}: {formatSize(bytes)}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                onChange={handleFileSelect}
                disabled={upload !== null || isTrashView}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={upload !== null || isTrashView}
                className="w-full sm:w-auto rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                Upload file
              </button>
            </div>
          </div>
        </section>

        {/* Folder tabs */}
        <section className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedFolder("all")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
              selectedFolder === "all"
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
            }`}
          >
            All files
          </button>
          <button
            type="button"
            onClick={() => setSelectedFolder("root")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
              selectedFolder === "root"
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
            }`}
          >
            No folder
          </button>

          {folders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelectedFolder(folder.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                selectedFolder === folder.id
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              {folder.name} ({folder.fileCount})
            </button>
          ))}

          <button
            type="button"
            onClick={() => void handleCreateFolder()}
            className="rounded-lg px-3 py-1.5 text-xs font-medium border border-dashed border-slate-400 bg-white text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            + New folder
          </button>

          <button
            type="button"
            onClick={() => setSelectedFolder("trash")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
              isTrashView
                ? "bg-rose-700 text-white border-rose-700"
                : "bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
            }`}
          >
            Trash{trashCount > 0 ? ` (${trashCount})` : ""}
          </button>

          {activeFolder ? (
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRenameFolder(activeFolder)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Rename folder
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteFolder(activeFolder)}
                className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                Delete folder
              </button>
            </div>
          ) : null}
        </section>

        {/* Search, sort, view mode */}
        <section className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search files..."
            className="flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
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
          <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                viewMode === "list"
                  ? "bg-slate-900 text-white"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                viewMode === "grid"
                  ? "bg-slate-900 text-white"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              Grid
            </button>
          </div>
        </section>

        {upload ? (
          <section className="rounded-xl border border-sky-200 bg-sky-50 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-sky-950 truncate">{upload.file.name}</p>
                <p className="text-xs text-sky-800">
                  {upload.stage === "uploading"
                    ? `Step 1/2 — Uploading to server: ${formatSize(upload.uploadedBytes)} / ${formatSize(upload.totalBytes)} (${serverUploadPct}%)${formatSpeedEta(upload.uploadedBytes, upload.totalBytes, upload.startedAt)}`
                    : upload.stage === "hashing"
                      ? "Step 2/2 — Computing SHA-256 checksum on server..."
                      : upload.stage === "uploading_main"
                        ? `Step 2/2 — Sending to Telegram: ${formatSize(upload.tgUploadedBytes)} / ${formatSize(upload.totalBytes)} (${tgUploadPct}%)${formatSpeedEta(upload.tgUploadedBytes, upload.totalBytes, upload.tgStartedAt)}`
                        : upload.stage === "copying_backup"
                          ? "Finalizing — Copying to backup channel..."
                          : "Checking upload status..."}
                </p>
              </div>
              {upload.stage === "uploading" ? (
                <button
                  type="button"
                  onClick={() => void handleCancelUpload()}
                  className="rounded-lg border border-sky-300 bg-white px-3 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100 cursor-pointer"
                >
                  Cancel
                </button>
              ) : null}
            </div>
            <div className="h-2 w-full rounded-full bg-sky-100 overflow-hidden">
              {upload.stage === "uploading" ? (
                <div className="h-full bg-sky-600 transition-all" style={{ width: `${serverUploadPct}%` }} />
              ) : upload.stage === "uploading_main" ? (
                <div className="h-full bg-emerald-600 transition-all" style={{ width: `${tgUploadPct}%` }} />
              ) : (
                <div className="h-full w-1/3 bg-sky-500/70 animate-pulse" />
              )}
            </div>
          </section>
        ) : null}

        {download ? (
          <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-indigo-950 truncate">
                  Downloading {download.file.name}
                </p>
                <p className="text-xs text-indigo-800">
                  {formatSize(download.downloadedBytes)} / {formatSize(download.totalBytes)} ({downloadPct}%)
                  {download.streamedToDisk ? " · streaming to disk" : " · browser downloads in memory"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadAbortRef.current?.abort()}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-1 text-xs font-medium text-indigo-900 hover:bg-indigo-100 cursor-pointer"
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

        {!upload && pendingUploads.length > 0 ? (
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
            <p className="text-xs font-semibold text-amber-950">
              Incomplete uploads ({pendingUploads.length})
            </p>
            <ul className="divide-y divide-amber-200/70">
              {pendingUploads.map((item) => (
                <li key={item.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-amber-950 truncate">{item.name}</p>
                    <p className="text-amber-800">
                      {formatSize(item.receivedBytes)} / {formatSize(item.totalSize)} received
                      {item.stage === "failed"
                        ? ` · Failed${item.errorMessage ? `: ${item.errorMessage}` : ""}`
                        : " · paused / incomplete"}
                    </p>
                  </div>
                  {item.stage === "uploading" || item.stage === "failed" ? (
                    <button
                      type="button"
                      onClick={() => void handleDiscardPending(item)}
                      className="shrink-0 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-950 hover:bg-amber-100 cursor-pointer"
                    >
                      Discard
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        ) : null}

        {shareTarget ? (
          <section className="rounded-xl border border-slate-300 bg-white p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-950">
                  Share &ldquo;{shareTarget.name}&rdquo;
                </h2>
                <p className="text-xs text-slate-500">
                  Anyone with this link can download until it expires, reaches its limit, is revoked, or is reported.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareTarget(null)}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <label htmlFor="share-expiry" className="block text-xs font-medium text-slate-700">
                  Expires in (hours)
                </label>
                <input
                  id="share-expiry"
                  type="number"
                  min={1}
                  max={720}
                  value={shareExpiresHours}
                  onChange={(e) => setShareExpiresHours(e.target.value)}
                  className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="share-limit" className="block text-xs font-medium text-slate-700">
                  Max downloads
                </label>
                <input
                  id="share-limit"
                  type="number"
                  min={1}
                  placeholder="Unlimited"
                  value={shareMaxDownloads}
                  onChange={(e) => setShareMaxDownloads(e.target.value)}
                  className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="share-password" className="block text-xs font-medium text-slate-700">
                  Password (optional)
                </label>
                <input
                  id="share-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="None"
                  value={sharePassword}
                  onChange={(e) => setSharePassword(e.target.value)}
                  className="w-40 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={shareBusy}
                onClick={() => void handleCreateShare()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                Create share link
              </button>
            </div>

            {createdShare ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 space-y-1">
                <p className="text-xs font-medium text-emerald-900">
                  New share link{createdShare.hasPassword ? " (password protected)" : ""} — copy it now:
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`${window.location.origin}${createdShare.urlPath}`}
                    className="flex-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        `${window.location.origin}${createdShare.urlPath}`,
                      );
                      setNotice("Share link copied to clipboard.");
                    }}
                    className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    Copy
                  </button>
                </div>
              </div>
            ) : null}

            {fileShares.length > 0 ? (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-700">Existing links</p>
                <ul className="divide-y divide-slate-100 text-xs">
                  {fileShares.map((s) => (
                    <li key={s.id} className="py-2 flex items-center justify-between gap-3">
                      <span className="text-slate-600">
                        Link <code className="font-mono">{s.id.slice(0, 8)}...</code>
                        {s.hasPassword ? " · Password" : ""} · {s.downloadCount}
                        {s.maxDownloads !== null ? ` / ${s.maxDownloads}` : ""} downloads ·{" "}
                        {s.revoked
                          ? "Revoked"
                          : s.expired
                            ? "Expired"
                            : `Expires ${new Date(s.expiresAt).toLocaleString()}`}
                      </span>
                      {!s.revoked && !s.expired ? (
                        <button
                          type="button"
                          disabled={shareBusy}
                          onClick={() => void handleRevokeShare(s.id)}
                          className="rounded border border-red-200 px-2 py-0.5 text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          Revoke
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}

        {selectedIds.length > 0 ? (
          <section className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-medium text-slate-800">
              {selectedIds.length} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {!isTrashView ? (
                <select
                  aria-label="Move selected files to folder"
                  defaultValue=""
                  disabled={busyId !== null}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const v = e.target.value;
                    e.target.value = "";
                    void handleBulkMove(v);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 disabled:opacity-60"
                >
                  <option value="">Move to folder...</option>
                  <option value="__root__">No folder</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={String(folder.id)}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleBulkAction()}
                className={`rounded-lg border px-3 py-1 font-medium cursor-pointer disabled:opacity-60 ${
                  isTrashView
                    ? "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                    : "border-red-200 bg-white text-red-700 hover:bg-red-50"
                }`}
              >
                {isTrashView ? "Restore selected" : "Trash selected"}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </section>
        ) : null}

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading your files...</div>
          ) : visibleFiles.length === 0 ? (
            <div className="p-8 text-center space-y-1">
              <p className="text-sm font-medium text-slate-800">
                {searchQuery.trim()
                  ? "No files match your search"
                  : isTrashView
                    ? "Trash is empty"
                    : "No files here yet"}
              </p>
              {!isTrashView && !searchQuery.trim() ? (
                <p className="text-xs text-slate-500">
                  Drag and drop a file anywhere here, or click &ldquo;Upload file&rdquo; above (up to{" "}
                  {formatSize(maxFileSize)}).
                </p>
              ) : null}
            </div>
          ) : viewMode === "grid" ? (
            <div className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleFiles.map((file) => {
                const previewKind = !isTrashView ? getPreviewKind(file) : null;
                return (
                <div
                  key={file.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden flex flex-col justify-between"
                >
                  {previewKind === "image" ? (
                    <button
                      type="button"
                      onClick={() => setPreviewFile(file)}
                      className="block w-full h-36 bg-slate-200 overflow-hidden cursor-pointer"
                    >
                      <img
                        src={`/api/files/${file.id}/preview`}
                        alt={file.name}
                        loading="lazy"
                        className="w-full h-full object-cover hover:scale-105 transition-transform"
                      />
                    </button>
                  ) : null}
                  <div className="p-4 flex flex-col justify-between gap-3 flex-1">
                    <div className="flex items-start gap-2 min-w-0">
                      <input
                        type="checkbox"
                        aria-label={`Select ${file.name}`}
                        checked={selectedIds.includes(file.id)}
                        onChange={() => toggleSelected(file.id)}
                        className="mt-1 shrink-0"
                      />
                      <div className="space-y-1 min-w-0">
                        {previewKind ? (
                          <button
                            type="button"
                            onClick={() => setPreviewFile(file)}
                            className="font-medium text-sm text-slate-900 hover:text-sky-700 truncate block max-w-full text-left cursor-pointer"
                            title={file.name}
                          >
                            {file.name}
                          </button>
                        ) : (
                          <p className="font-medium text-sm text-slate-900 truncate" title={file.name}>
                            {file.name}
                          </p>
                        )}
                        <p className="text-xs text-slate-500">
                          {formatSize(file.size)} · {formatDate(file.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {isTrashView ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === file.id}
                            onClick={() => void handleRestoreFile(file)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            disabled={busyId === file.id}
                            onClick={() => void handleDeleteFileForever(file)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Delete forever
                          </button>
                        </>
                      ) : (
                        <>
                          {previewKind ? (
                            <button
                              type="button"
                              onClick={() => setPreviewFile(file)}
                              className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100 cursor-pointer"
                            >
                              Preview
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={download !== null}
                            onClick={() => void handleDownloadFile(file)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                          >
                            Download
                          </button>
                          <button
                            type="button"
                            onClick={() => void openSharePanel(file)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                          >
                            Share
                          </button>
                          <button
                            type="button"
                            disabled={busyId === file.id}
                            onClick={() => void handleRenameFile(file)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            disabled={busyId === file.id}
                            onClick={() => void handleTrashFile(file)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Trash
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="pl-4 pr-1 py-3 w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all files"
                        checked={
                          visibleFiles.length > 0 &&
                          visibleFiles.every((f) => selectedIds.includes(f.id))
                        }
                        onChange={(e) =>
                          setSelectedIds(
                            e.target.checked ? visibleFiles.map((f) => f.id) : [],
                          )
                        }
                      />
                    </th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3 whitespace-nowrap">Size</th>
                    <th className="px-4 py-3 whitespace-nowrap hidden md:table-cell">
                      {isTrashView ? "Trashed" : "Uploaded"}
                    </th>
                    {!isTrashView ? <th className="px-4 py-3 whitespace-nowrap">Folder</th> : null}
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {visibleFiles.map((file) => (
                    <tr key={file.id} className="hover:bg-slate-50">
                      <td className="pl-4 pr-1 py-3 w-8">
                        <input
                          type="checkbox"
                          aria-label={`Select ${file.name}`}
                          checked={selectedIds.includes(file.id)}
                          onChange={() => toggleSelected(file.id)}
                        />
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 max-w-[180px] sm:max-w-[260px] truncate">
                        {!isTrashView && getPreviewKind(file) ? (
                          <button
                            type="button"
                            onClick={() => setPreviewFile(file)}
                            className="hover:text-sky-700 truncate max-w-full text-left cursor-pointer"
                            title={file.name}
                          >
                            {file.name}
                          </button>
                        ) : (
                          file.name
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatSize(file.size)}
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap hidden md:table-cell">
                        {formatDate(isTrashView ? file.deletedAt ?? file.createdAt : file.createdAt)}
                      </td>
                      {!isTrashView ? (
                        <td className="px-4 py-3 whitespace-nowrap">
                          <select
                            aria-label={`Folder for ${file.name}`}
                            value={file.folderId === null ? "" : String(file.folderId)}
                            disabled={busyId === file.id}
                            onChange={(e) => void handleMoveFile(file, e.target.value)}
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 disabled:opacity-60"
                          >
                            <option value="">No folder</option>
                            {folders.map((folder) => (
                              <option key={folder.id} value={String(folder.id)}>
                                {folder.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      ) : null}
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        {isTrashView ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === file.id}
                              onClick={() => void handleRestoreFile(file)}
                              className="inline-block rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              disabled={busyId === file.id}
                              onClick={() => void handleDeleteFileForever(file)}
                              className="inline-block rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              Delete forever
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busyId === file.id}
                              onClick={() => void handleRenameFile(file)}
                              className="inline-block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => void openSharePanel(file)}
                              className="inline-block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                            >
                              Share
                            </button>
                            <button
                              type="button"
                              disabled={download !== null}
                              onClick={() => void handleDownloadFile(file)}
                              className="inline-block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                            >
                              Download
                            </button>
                            <button
                              type="button"
                              disabled={busyId === file.id}
                              onClick={() => void handleTrashFile(file)}
                              className="inline-block rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                            >
                              Trash
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setShowActivity((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <span>Recent activity ({activity.length})</span>
            <span>{showActivity ? "Hide" : "Show"}</span>
          </button>
          {showActivity ? (
            activity.length === 0 ? (
              <div className="px-4 pb-4 text-xs text-slate-500">No activity recorded yet.</div>
            ) : (
              <ul className="border-t border-slate-100 divide-y divide-slate-100 text-xs">
                {activity.map((item) => (
                  <li key={item.id} className="px-4 py-2 flex items-center justify-between gap-3">
                    <span className="text-slate-700 truncate">
                      <span className="capitalize font-medium text-slate-900">{item.action}</span>{" "}
                      {item.targetName}
                    </span>
                    <span className="text-slate-400 whitespace-nowrap">
                      {formatDate(item.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-5 py-4 text-xs text-slate-500">
          SkyLocker uses the Telegram API and is not affiliated with Telegram.
        </div>
      </footer>

      {previewFile ? (
        <PreviewModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
          onDownload={(f) => {
            setPreviewFile(null);
            void handleDownloadFile(f);
          }}
        />
      ) : null}
    </div>
  );
}

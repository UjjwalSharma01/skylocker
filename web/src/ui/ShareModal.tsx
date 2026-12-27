import { useEffect, useState } from "react";
import type { CreatedShare, FileItem, FolderItem, ShareSummary } from "../api.ts";
import { QrCode } from "./QrCode.tsx";

export type ShareTarget =
  | { kind: "file"; item: FileItem }
  | { kind: "folder"; item: FolderItem };

interface ShareModalProps {
  target: ShareTarget;
  expiresHours: string;
  onExpiresHoursChange: (value: string) => void;
  maxDownloads: string;
  onMaxDownloadsChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  label: string;
  onLabelChange: (value: string) => void;
  allowPreview: boolean;
  onAllowPreviewChange: (value: boolean) => void;
  allowDownload: boolean;
  onAllowDownloadChange: (value: boolean) => void;
  createdShare: CreatedShare | null;
  shares: ShareSummary[];
  busy: boolean;
  onCreate: () => void;
  onRevoke: (prefix: string) => void;
  onCopy: (url: string) => void;
  onClose: () => void;
}

const EXPIRY_PRESETS = [
  { label: "1h", hours: "1" },
  { label: "24h", hours: "24" },
  { label: "7d", hours: "168" },
  { label: "30d", hours: "720" },
  { label: "1y", hours: "8760" },
] as const;

function formatExpiryShort(hoursStr: string): string {
  const h = Number(hoursStr);
  if (!Number.isFinite(h) || h <= 0) return "";
  if (h % 8760 === 0) return `${h / 8760}y`;
  if (h % 24 === 0) return `${h / 24}d`;
  return `${h}h`;
}

export function ShareModal({
  target,
  expiresHours,
  onExpiresHoursChange,
  maxDownloads,
  onMaxDownloadsChange,
  password,
  onPasswordChange,
  label,
  onLabelChange,
  allowPreview,
  onAllowPreviewChange,
  allowDownload,
  onAllowDownloadChange,
  createdShare,
  shares,
  busy,
  onCreate,
  onRevoke,
  onCopy,
  onClose,
}: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [showPass, setShowPass] = useState(false);

  const isFolder = target.kind === "folder";
  const isEncryptedFolder = isFolder && Boolean(target.item.encrypted);

  useEffect(() => {
    setCopied(false);
  }, [createdShare?.token]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fullUrl = createdShare ? `${window.location.origin}${createdShare.urlPath}` : "";

  function handleCopy() {
    if (!fullUrl) return;
    onCopy(fullUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0B0B]/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${isFolder ? "folder" : "file"}`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[20px] border border-[#262626] bg-[#141414] shadow-2xl"
      >
        <div className="h-[2px] w-full bg-[#0A66F5]" aria-hidden="true" />

        <div className="p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display font-semibold text-lg text-[#F2F2F2] truncate">
                  Share {isFolder ? "folder " : ""}&ldquo;{target.item.name}&rdquo;
                </h2>
                {isEncryptedFolder ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#0A66F5]/35 bg-[#0A66F5]/12 px-2 py-0.5 text-[10px] font-medium text-[#6BA5FF]">
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-2.5 w-2.5" aria-hidden="true">
                      <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
                    </svg>
                    Encrypted
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-[#9A9A9A]">
                {isFolder
                  ? "Only files inside this folder are shared. Customize access below."
                  : "Anyone with this link can download until it expires, hits its limit, or is revoked."}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close share dialog"
              className="shrink-0 rounded-[10px] border border-[#2A2A2A] px-2.5 py-1 text-xs font-medium text-[#9A9A9A] hover:text-[#F2F2F2] hover:bg-[#1E1E1E] cursor-pointer"
            >
              Close
            </button>
          </div>

          {isEncryptedFolder ? (
            <div className="rounded-[12px] border border-[#0A66F5]/30 bg-[#0A66F5]/10 px-3.5 py-2.5 text-xs text-[#9CC2FF]">
              Recipients will also need this folder&apos;s passphrase to unlock its contents.
            </div>
          ) : null}

          {/* Controls */}
          <div className="space-y-4">
            {isFolder ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="share-label"
                  className="block text-xs font-medium text-[#D4D4D4]"
                >
                  Custom title <span className="text-[#7A7A7A] font-normal">(optional)</span>
                </label>
                <input
                  id="share-label"
                  type="text"
                  maxLength={80}
                  value={label}
                  onChange={(e) => onLabelChange(e.target.value)}
                  placeholder={target.item.name}
                  className="w-full rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3.5 py-2 text-sm text-[#F2F2F2] placeholder:text-[#666] focus:border-[#0A66F5] focus:outline-none"
                />
              </div>
            ) : null}

            {/* Expiry presets + custom */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="share-expiry"
                  className="block text-xs font-medium text-[#D4D4D4]"
                >
                  Expires in
                </label>
                <span className="text-[11px] text-[#7A7A7A] tabular-nums">
                  {formatExpiryShort(expiresHours) ? `${formatExpiryShort(expiresHours)} from now` : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {EXPIRY_PRESETS.map((preset) => {
                  const active = expiresHours === preset.hours;
                  return (
                    <button
                      key={preset.hours}
                      type="button"
                      onClick={() => onExpiresHoursChange(preset.hours)}
                      className={`rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-[#0A66F5] text-[#F2F2F2]"
                          : "border border-[#2A2A2A] bg-[#0B0B0B] text-[#B8B8B8] hover:text-[#F2F2F2] hover:border-[#3A3A3A]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <div className="flex items-center gap-1.5 ml-auto">
                  <input
                    id="share-expiry"
                    type="number"
                    min={1}
                    max={isFolder ? 8760 : 720}
                    value={expiresHours}
                    onChange={(e) => onExpiresHoursChange(e.target.value)}
                    className="w-20 rounded-[10px] border border-[#2A2A2A] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-[#F2F2F2] tabular-nums focus:border-[#0A66F5] focus:outline-none"
                  />
                  <span className="text-[11px] text-[#7A7A7A]">hrs</span>
                </div>
              </div>
            </div>

            {/* Max downloads + Link password */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="share-limit"
                    className="block text-xs font-medium text-[#D4D4D4]"
                  >
                    Max downloads
                  </label>
                  {maxDownloads ? (
                    <button
                      type="button"
                      onClick={() => onMaxDownloadsChange("")}
                      className="text-[11px] text-[#6BA5FF] hover:underline cursor-pointer"
                    >
                      Unlimited
                    </button>
                  ) : null}
                </div>
                <input
                  id="share-limit"
                  type="number"
                  min={1}
                  max={10000}
                  placeholder="Unlimited"
                  value={maxDownloads}
                  onChange={(e) => onMaxDownloadsChange(e.target.value)}
                  className="w-full rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3 py-2 text-sm text-[#F2F2F2] placeholder:text-[#666] tabular-nums focus:border-[#0A66F5] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="share-password"
                  className="block text-xs font-medium text-[#D4D4D4]"
                >
                  {isEncryptedFolder ? "Extra link password" : "Password"}{" "}
                  <span className="text-[#7A7A7A] font-normal">(optional)</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="share-password"
                    type={showPass ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="None"
                    value={password}
                    onChange={(e) => onPasswordChange(e.target.value)}
                    className="flex-1 min-w-0 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3 py-2 text-sm text-[#F2F2F2] placeholder:text-[#666] focus:border-[#0A66F5] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="shrink-0 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-2.5 py-2 text-[11px] font-medium text-[#B8B8B8] hover:text-[#F2F2F2] cursor-pointer"
                  >
                    {showPass ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
            </div>

            {/* Folder permissions */}
            {isFolder ? (
              <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#242424] bg-[#0B0B0B] px-3.5 py-2.5">
                <label className="inline-flex items-center gap-2 text-xs text-[#D4D4D4] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowPreview}
                    onChange={(e) => onAllowPreviewChange(e.target.checked)}
                    className="accent-[#0A66F5]"
                  />
                  <span>Allow preview</span>
                </label>
                <label
                  className={`inline-flex items-center gap-2 text-xs ${
                    isEncryptedFolder
                      ? "text-[#7A7A7A] cursor-not-allowed"
                      : "text-[#D4D4D4] cursor-pointer"
                  }`}
                  title={
                    isEncryptedFolder
                      ? "Required so recipients can decrypt files in the browser"
                      : undefined
                  }
                >
                  <input
                    type="checkbox"
                    checked={isEncryptedFolder ? true : allowDownload}
                    disabled={isEncryptedFolder}
                    onChange={(e) => onAllowDownloadChange(e.target.checked)}
                    className="accent-[#0A66F5]"
                  />
                  <span>Allow downloads</span>
                </label>
                {isEncryptedFolder ? (
                  <span className="text-[10px] text-[#7A7A7A] ml-auto">
                    On for decryption
                  </span>
                ) : !allowPreview && !allowDownload ? (
                  <span className="text-[10px] text-[#FF8A8A] ml-auto">
                    Pick at least one
                  </span>
                ) : null}
              </div>
            ) : null}

            <button
              type="button"
              disabled={busy || (isFolder && !isEncryptedFolder && !allowPreview && !allowDownload)}
              onClick={onCreate}
              className="w-full rounded-[12px] bg-[#0A66F5] px-4 py-2.5 text-sm font-medium text-[#F2F2F2] hover:bg-[#1E75FF] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {busy ? "Generating link…" : createdShare ? "Generate another link" : "Generate link"}
            </button>
          </div>

          {/* Newly created link */}
          {createdShare ? (
            <div className="rounded-[14px] border border-[#0A66F5]/35 bg-[#0A66F5]/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-[#F2F2F2] mr-1">
                  Link ready
                </span>
                {createdShare.hasPassword ? (
                  <span className="rounded-full bg-[#0B0B0B]/70 border border-[#0A66F5]/30 px-2 py-0.5 text-[10px] text-[#9CC2FF]">
                    Password
                  </span>
                ) : null}
                {createdShare.encrypted ? (
                  <span className="rounded-full bg-[#0B0B0B]/70 border border-[#0A66F5]/30 px-2 py-0.5 text-[10px] text-[#9CC2FF]">
                    Passphrase required
                  </span>
                ) : null}
                {isFolder && createdShare.allowDownload === false ? (
                  <span className="rounded-full bg-[#0B0B0B]/70 border border-[#2A2A2A] px-2 py-0.5 text-[10px] text-[#D4D4D4]">
                    View only
                  </span>
                ) : null}
                {isFolder && createdShare.allowPreview === false ? (
                  <span className="rounded-full bg-[#0B0B0B]/70 border border-[#2A2A2A] px-2 py-0.5 text-[10px] text-[#D4D4D4]">
                    No preview
                  </span>
                ) : null}
              </div>
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <div className="shrink-0">
                  <QrCode value={fullUrl} size={120} label="Share link QR code" />
                </div>
                <div className="flex-1 w-full space-y-2 min-w-0">
                  <input
                    type="text"
                    readOnly
                    value={fullUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full rounded-[10px] border border-[#0A66F5]/35 bg-[#0B0B0B] px-3 py-2 text-xs font-mono text-[#F2F2F2]"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="rounded-[10px] bg-[#0A66F5] px-3.5 py-1.5 text-xs font-medium text-[#F2F2F2] hover:bg-[#1E75FF] cursor-pointer transition-colors"
                  >
                    {copied ? "Copied ✓" : "Copy link"}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Existing links */}
          {shares.length > 0 ? (
            <div className="space-y-2 pt-3 border-t border-[#242424]">
              <p className="text-xs font-medium text-[#9A9A9A]">Existing links</p>
              <ul className="divide-y divide-[#222] text-xs max-h-44 overflow-y-auto">
                {shares.map((s) => (
                  <li key={s.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[#E5E5E5] truncate">
                        {s.label ? (
                          <span className="font-medium">{s.label}</span>
                        ) : (
                          <code className="font-mono">{s.id.slice(0, 8)}...</code>
                        )}
                        {s.hasPassword ? (
                          <span className="ml-1.5 rounded bg-[#222] px-1.5 py-0.5 text-[10px] text-[#9CC2FF]">
                            Password
                          </span>
                        ) : null}
                        {isFolder && s.allowDownload === false ? (
                          <span className="ml-1.5 rounded bg-[#222] px-1.5 py-0.5 text-[10px] text-[#D4D4D4]">
                            View only
                          </span>
                        ) : null}
                        {isFolder && s.allowPreview === false ? (
                          <span className="ml-1.5 rounded bg-[#222] px-1.5 py-0.5 text-[10px] text-[#9A9A9A]">
                            No preview
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-[#7A7A7A] tabular-nums">
                        {s.downloadCount}
                        {s.maxDownloads !== null ? ` / ${s.maxDownloads}` : ""} downloads ·{" "}
                        {s.revoked
                          ? "Revoked"
                          : s.expired
                            ? "Expired"
                            : `Expires ${new Date(s.expiresAt).toLocaleDateString()}`}
                      </p>
                    </div>
                    {!s.revoked && !s.expired ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRevoke(s.id)}
                        className="shrink-0 rounded-[8px] border border-[#FF5C5C]/30 px-2.5 py-1 text-[11px] text-[#FF8A8A] hover:bg-[#FF5C5C]/15 cursor-pointer"
                      >
                        Revoke
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

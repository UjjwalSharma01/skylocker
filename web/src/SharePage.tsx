import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  fetchPublicShare,
  reportShareLink,
  unlockPublicShare,
  type PublicFolderInfo,
  type PublicShareInfo,
} from "./api.ts";
import { FileIcon } from "./ui/FileIcon.tsx";
import { RollText } from "./ui/RollText.tsx";
import { LoadingDots } from "./ui/LoadingDots.tsx";
import { CLOUD_ENABLED } from "./config.ts";

interface SharePageProps {
  token: string;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export default function SharePage({ token }: SharePageProps) {
  const [info, setInfo] = useState<PublicShareInfo | null>(null);
  const [folderInfo, setFolderInfo] = useState<PublicFolderInfo | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [e2eePass, setE2eePass] = useState("");
  const [e2eeShow, setE2eeShow] = useState(false);
  const [e2eeBusy, setE2eeBusy] = useState(false);
  const [e2eeProgress, setE2eeProgress] = useState<number>(0);

  const [showReport, setShowReport] = useState(false);
  const [reason, setReason] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportDone, setReportDone] = useState<string | null>(null);

  const loadShare = useCallback(async () => {
    if (!CLOUD_ENABLED) {
      setLoading(false);
      return;
    }
    try {
      const status = await fetchPublicShare(token);
      if (status.requiresPassword && !status.unlocked) {
        setNeedsPassword(true);
        setInfo(null);
        setFolderInfo(null);
      } else if (status.kind === "folder" && status.folder) {
        setNeedsPassword(false);
        setInfo(null);
        setFolderInfo(status.folder);
      } else {
        setNeedsPassword(false);
        setFolderInfo(null);
        setInfo(status.file ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Share link not available.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadShare();
  }, [loadShare]);

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUnlocking(true);
    setError(null);
    try {
      await unlockPublicShare(token, password);
      setPassword("");
      setLoading(true);
      await loadShare();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wrong password.");
    } finally {
      setUnlocking(false);
    }
  }

  async function handleReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim()) return;
    setReporting(true);
    setError(null);
    try {
      const message = await reportShareLink(token, reason.trim());
      setReportDone(message);
      setInfo(null);
      setNeedsPassword(false);
      setShowReport(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send report.");
    } finally {
      setReporting(false);
    }
  }

  async function handleE2eeDownload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!info || e2eeBusy) return;
    if (e2eePass.length < 4) {
      setError("Enter the passphrase (at least 4 characters).");
      return;
    }
    setE2eeBusy(true);
    setE2eeProgress(0);
    setError(null);
    try {
      const response = await fetch(`/api/shares/${encodeURIComponent(token)}/download`, {
        method: "GET",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Could not download encrypted file.");
      }
      const total = Number(response.headers.get("content-length") || 0) || info.size;
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            loaded += value.byteLength;
            setE2eeProgress(Math.min(100, Math.round((loaded / Math.max(1, total)) * 100)));
          }
        }
      } else {
        chunks.push(new Uint8Array(await response.arrayBuffer()));
        setE2eeProgress(100);
      }

      const fullLen = chunks.reduce((s, c) => s + c.byteLength, 0);
      const joined = new Uint8Array(fullLen);
      let pos = 0;
      for (const c of chunks) {
        joined.set(c, pos);
        pos += c.byteLength;
      }

      const { decryptBytesInBrowser } = await import("./telegram/e2ee.ts");
      const decrypted = await decryptBytesInBrowser(joined, e2eePass);
      const blob = new Blob([decrypted.bytes as BlobPart], {
        type: decrypted.meta.type || "application/octet-stream",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = decrypted.meta.name || "unlocked-file";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setE2eePass("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Wrong passphrase — please try again.",
      );
    } finally {
      setE2eeBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--color-page)] text-[var(--color-ink)] flex flex-col justify-center items-center px-5 py-12">
      <div className="w-full max-w-[440px] space-y-6">
        {/* Brand */}
        <a
          href="/"
          className="flex items-center justify-center gap-2 font-display font-semibold text-lg tracking-tight text-[var(--color-ink)] hover:opacity-85 transition-opacity"
        >
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A66F5] text-[#F2F2F2]"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
              <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
            </svg>
          </span>
          <span>SkyLocker</span>
        </a>

        {/* Clean matte card with crisp blue top accent */}
        <div className="relative rounded-[20px] border border-[#262626] bg-[#141414] overflow-hidden shadow-2xl">
          <div className="h-[2px] w-full bg-[#0A66F5]" aria-hidden="true" />

          <div className="relative z-10 p-7 sm:p-9 space-y-6">
            {!CLOUD_ENABLED ? (
              <div className="text-center space-y-4 py-2">
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[16px] bg-[#0B0B0B]/70 border border-[#2A2A2A] text-[#FFD59A]">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                    <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
                  </svg>
                </div>
                <span className="inline-flex rounded-full border border-[#FFB020]/35 bg-[#FFB020]/10 px-3 py-1 text-[11px] font-medium text-[#FFD59A]">
                  Under development
                </span>
                <h1 className="font-display font-semibold text-2xl text-[#F2F2F2]">
                  Share links are coming soon
                </h1>
                <p className="text-sm text-[#9A9A9A] leading-relaxed">
                  Right now, you can store, preview, and download files directly in your own Telegram.
                </p>
                <a
                  href="/"
                  className="inline-flex w-full items-center justify-center rounded-[14px] bg-[#F2F2F2] text-[#0B0B0B] px-5 py-3.5 text-base font-medium hover:bg-[#CFC6FF] transition-colors"
                >
                  <RollText>Go home</RollText>
                </a>
              </div>
            ) : loading ? (
              <p className="text-sm text-[#9A9A9A] text-center py-6">Loading file...</p>
            ) : reportDone ? (
              <div className="rounded-[14px] border border-[#FFB020]/35 bg-[#FFB020]/10 p-4 text-sm text-[#FFD59A] text-center leading-relaxed">
                {reportDone}
              </div>
            ) : needsPassword ? (
              <form onSubmit={(e) => void handleUnlock(e)} className="space-y-4">
                <div className="text-center space-y-1.5">
                  <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[16px] bg-[#0B0B0B]/70 border border-[#2A2A2A] text-[#CFC6FF]">
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                      <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
                    </svg>
                  </div>
                  <h1 className="font-display font-semibold text-2xl text-[#F2F2F2]">
                    Password required
                  </h1>
                  <p className="text-xs text-[#9A9A9A]">
                    Enter the password to download this shared file.
                  </p>
                </div>

                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter share password"
                  className="w-full rounded-[14px] border border-[#2A2A2A] bg-[#0B0B0B]/85 px-4 py-3 text-base text-[#F2F2F2] placeholder:text-[#9A9A9A]/60 focus:border-[#0A66F5] focus:outline-none"
                />

                {error ? (
                  <div
                    role="alert"
                    className="rounded-[12px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/12 px-3.5 py-2.5 text-xs text-[#FF9B9B]"
                  >
                    {error}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={unlocking}
                  className="w-full rounded-[14px] bg-[#F2F2F2] text-[#0B0B0B] px-5 py-3.5 text-base font-medium hover:bg-[#CFC6FF] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <RollText>{unlocking ? "Unlocking..." : "Unlock file"}</RollText>
                </button>
              </form>
            ) : error && !info && !folderInfo ? (
              <div
                role="alert"
                className="rounded-[14px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/12 p-4 text-sm text-[#FF9B9B] text-center"
              >
                {error}
              </div>
            ) : folderInfo ? (
              <div className="space-y-4">
                <div className="text-center space-y-1.5">
                  <span className="inline-flex rounded-full border border-[#0A66F5]/40 bg-[#0A66F5]/15 px-3 py-1 text-[11px] font-medium text-[#9CC2FF]">
                    Shared folder · {folderInfo.items.length}{" "}
                    {folderInfo.items.length === 1 ? "file" : "files"}
                  </span>
                  <h1 className="font-display font-semibold text-2xl text-[#F2F2F2] break-words">
                    {folderInfo.name}
                  </h1>
                  <p className="text-xs text-[#9A9A9A]/80">
                    Expires {new Date(folderInfo.expiresAt).toLocaleString()}
                    {folderInfo.maxDownloads !== null
                      ? ` · ${folderInfo.downloadCount} / ${folderInfo.maxDownloads} downloads`
                      : ""}
                  </p>
                </div>

                {folderInfo.items.length === 0 ? (
                  <p className="text-xs text-[#9A9A9A] text-center py-4">
                    This folder has no shared files yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#2A2A2A] rounded-[16px] border border-[#2A2A2A] bg-[#0B0B0B]/70 overflow-hidden max-h-[360px] overflow-y-auto">
                    {folderInfo.items.map((item) => (
                      <li
                        key={item.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileIcon name={item.name} mimeType={item.mimeType} size="sm" showExt />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#F2F2F2] truncate" title={item.name}>
                              {item.name}
                            </p>
                            <p className="text-[11px] text-[#9A9A9A] tabular-nums">
                              {formatSize(item.size)}
                            </p>
                          </div>
                        </div>
                        <a
                          href={`/api/shares/${encodeURIComponent(token)}/items/${encodeURIComponent(item.id)}/download`}
                          className="shrink-0 rounded-[10px] bg-[#F2F2F2] text-[#0B0B0B] px-3 py-1.5 text-xs font-semibold hover:bg-[#CFC6FF] transition-colors"
                        >
                          Download
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : info ? (
              <>
                <div className="text-center space-y-4">
                  <div className="flex justify-center">
                    {info.clientEncrypted ? (
                      <span className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] border border-[#0A66F5]/25 bg-[#0A66F5]/12 text-[#3B82F6]">
                        <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                          <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
                        </svg>
                      </span>
                    ) : (
                      <FileIcon name={info.name} size="lg" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <h1 className="font-display font-semibold text-xl text-[#F2F2F2] break-words">
                      {info.clientEncrypted ? "Locked file" : info.name}
                    </h1>
                    <p className="text-xs text-[#9A9A9A] tabular-nums">
                      {formatSize(info.size)} · Expires {new Date(info.expiresAt).toLocaleString()}
                      {info.maxDownloads !== null
                        ? ` · ${info.downloadCount} / ${info.maxDownloads} downloads`
                        : ""}
                    </p>
                  </div>
                </div>

                {info.clientEncrypted ? (
                  <form onSubmit={(e) => void handleE2eeDownload(e)} className="space-y-3">
                    <p className="text-xs text-[#9A9A9A] text-center">
                      Enter the passphrase from the sender to unlock this file.
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type={e2eeShow ? "text" : "password"}
                        value={e2eePass}
                        onChange={(e) => {
                          setE2eePass(e.target.value);
                          setError(null);
                        }}
                        placeholder="Passphrase"
                        minLength={4}
                        required
                        className="flex-1 min-w-0 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3.5 py-2.5 text-sm text-[#F2F2F2] placeholder:text-[#666] focus:border-[#0A66F5] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setE2eeShow((v) => !v)}
                        className="shrink-0 rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B] px-3.5 py-2.5 text-xs font-medium text-[#D4D4D4] hover:bg-[#1F1F1F] cursor-pointer transition-colors"
                      >
                        {e2eeShow ? "Hide" : "Show"}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={e2eeBusy || e2eePass.length < 4}
                      className="flex w-full items-center justify-center gap-1.5 rounded-[12px] bg-[#0A66F5] text-[#F2F2F2] px-5 py-3 text-sm font-medium hover:bg-[#1E75FF] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {e2eeBusy ? (
                        <>
                          <span>Decrypting</span>
                          <LoadingDots label="Decrypting" className="text-[#F2F2F2]" />
                          <span className="tabular-nums">{e2eeProgress}%</span>
                        </>
                      ) : (
                        <RollText>Unlock &amp; download</RollText>
                      )}
                    </button>
                    {e2eeBusy ? (
                      <div className="h-1 w-full rounded-full bg-[#242424] overflow-hidden">
                        <div
                          className="h-full bg-[#0A66F5] transition-all"
                          style={{ width: `${e2eeProgress}%` }}
                        />
                      </div>
                    ) : null}
                  </form>
                ) : (
                  <a
                    href={`/api/shares/${encodeURIComponent(token)}/download`}
                    className="flex w-full items-center justify-center rounded-[12px] bg-[#0A66F5] text-[#F2F2F2] px-5 py-3 text-sm font-medium hover:bg-[#1E75FF] transition-colors"
                  >
                    <RollText>Download</RollText>
                  </a>
                )}

                {error ? (
                  <div
                    role="alert"
                    className="rounded-[12px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/12 px-3.5 py-2.5 text-xs text-[#FF9B9B]"
                  >
                    {error}
                  </div>
                ) : null}

                {!showReport ? (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setShowReport(true)}
                      className="text-xs text-[#9A9A9A] hover:text-[#FF8A8A] underline transition-colors cursor-pointer"
                    >
                      Report this file
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => void handleReport(e)}
                    className="space-y-3 pt-4 border-t border-[#2A2A2A]"
                  >
                    <label
                      htmlFor="report-reason"
                      className="block text-xs font-medium text-[#F2F2F2]"
                    >
                      Why are you reporting this file?
                    </label>
                    <textarea
                      id="report-reason"
                      rows={3}
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Short reason (e.g. spam, illegal content, malware)"
                      className="w-full rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B]/85 px-3 py-2 text-sm text-[#F2F2F2] placeholder:text-[#9A9A9A]/60 focus:border-[#FF5C5C] focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={reporting}
                        className="flex-1 rounded-[12px] bg-[#FF5C5C] px-3 py-2 text-xs font-semibold text-[#0B0B0B] hover:bg-[#FF7373] disabled:opacity-50 cursor-pointer"
                      >
                        {reporting ? "Sending..." : "Report this file"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowReport(false)}
                        className="rounded-[12px] border border-[#2A2A2A] bg-[#0B0B0B]/60 px-3 py-2 text-xs font-medium text-[#9A9A9A] hover:text-[#F2F2F2] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </>
            ) : null}
          </div>
        </div>

        <p className="text-center text-xs text-[var(--color-muted)]">
          Uses the Telegram API. Not affiliated with Telegram.
        </p>
      </div>
    </div>
  );
}

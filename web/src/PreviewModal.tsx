import { useEffect, useState, type ChangeEvent } from "react";
import type { FileItem } from "./api.ts";
import { RichTextViewer, ZipEntriesViewer, parseZipEntries, type ZipEntryInfo } from "./ui/RichViewer.tsx";

interface PreviewModalProps {
  file: FileItem;
  onClose: () => void;
  onDownload: (file: FileItem) => void;
  onPrev?: () => void;
  onNext?: () => void;
}

export function getPreviewKind(
  file: FileItem,
): "image" | "video" | "audio" | "pdf" | "text" | "zip" | null {
  const mime = (file.mimeType || "").toLowerCase();
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";

  if (
    ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(mime) ||
    ["jpg", "jpeg", "png", "gif", "webp"].includes(ext)
  ) {
    return "image";
  }
  if (
    ["video/mp4", "video/webm"].includes(mime) ||
    ["mp4", "webm", "mov"].includes(ext)
  ) {
    return "video";
  }
  if (
    mime === "audio/mpeg" ||
    ["mp3", "wav", "ogg", "m4a", "flac"].includes(ext)
  ) {
    return "audio";
  }
  if (mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (["txt", "md", "csv", "json", "log"].includes(ext)) {
    return "text";
  }
  if (ext === "zip" || mime === "application/zip") {
    return "zip";
  }
  return null;
}

function srtToVtt(srt: string): string {
  const normalized = srt.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const converted = normalized.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    "$1.$2",
  );
  return `WEBVTT\n\n${converted}`;
}

export default function PreviewModal({
  file,
  onClose,
  onDownload,
  onPrev,
  onNext,
}: PreviewModalProps) {
  const kind = getPreviewKind(file);
  const previewUrl = `/api/files/${file.id}/preview`;

  const [textContent, setTextContent] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [zipEntries, setZipEntries] = useState<ZipEntryInfo[] | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);
  const [subtitleName, setSubtitleName] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && onPrev) onPrev();
      else if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  useEffect(() => {
    setTextContent(null);
    setTextError(null);
    if (kind !== "text") return;
    let active = true;
    fetch(previewUrl, { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load text preview.");
        return res.text();
      })
      .then((text) => {
        if (active) setTextContent(text.slice(0, 100_000));
      })
      .catch((err) => {
        if (active) {
          setTextError(err instanceof Error ? err.message : "Preview failed.");
        }
      });
    return () => {
      active = false;
    };
  }, [kind, previewUrl]);

  useEffect(() => {
    setZipEntries(null);
    setZipError(null);
    if (kind !== "zip") return;
    if (file.size > 25 * 1024 * 1024) {
      setZipError("Archive is larger than 25 MB. Use Download to inspect it.");
      return;
    }
    let active = true;
    fetch(previewUrl, { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not read ZIP archive.");
        return new Uint8Array(await res.arrayBuffer());
      })
      .then((bytes) => {
        if (active) setZipEntries(parseZipEntries(bytes));
      })
      .catch((err) => {
        if (active) setZipError(err instanceof Error ? err.message : "Could not read ZIP.");
      });
    return () => {
      active = false;
    };
  }, [kind, previewUrl, file.size]);

  useEffect(() => {
    return () => {
      if (subtitleUrl) URL.revokeObjectURL(subtitleUrl);
    };
  }, [subtitleUrl]);

  async function handleSubtitlePick(event: ChangeEvent<HTMLInputElement>) {
    const sub = event.target.files?.[0];
    event.target.value = "";
    if (!sub) return;
    const raw = await sub.text();
    const vttText = sub.name.toLowerCase().endsWith(".srt") ? srtToVtt(raw) : raw;
    if (subtitleUrl) URL.revokeObjectURL(subtitleUrl);
    const blob = new Blob([vttText], { type: "text/vtt" });
    setSubtitleUrl(URL.createObjectURL(blob));
    setSubtitleName(sub.name);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0B0B]/85 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.name}`}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] rounded-[24px] border border-[var(--color-border-subtle)] bg-[#161616] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[var(--color-border-subtle)] flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#F2F2F2] truncate">{file.name}</h2>
          <div className="flex items-center gap-2 shrink-0">
            {onPrev || onNext ? (
              <div className="flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={onPrev}
                  disabled={!onPrev}
                  aria-label="Previous file"
                  className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-2.5 py-1.5 text-xs font-medium text-[#F2F2F2] hover:bg-[#242424] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  &larr;
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  disabled={!onNext}
                  aria-label="Next file"
                  className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-2.5 py-1.5 text-xs font-medium text-[#F2F2F2] hover:bg-[#242424] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  &rarr;
                </button>
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => onDownload(file)}
              className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-3 py-1.5 text-xs font-medium text-[#F2F2F2] hover:bg-[#242424] cursor-pointer"
            >
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[10px] bg-[#F2F2F2] px-3 py-1.5 text-xs font-medium text-[#0B0B0B] hover:bg-[#CFC6FF] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#0B0B0B] flex flex-col items-center justify-center p-4 min-h-[260px]">
          {kind === "image" ? (
            <img
              src={previewUrl}
              alt={file.name}
              className="max-w-full max-h-[72vh] object-contain rounded-[12px]"
            />
          ) : kind === "video" ? (
            <div className="w-full space-y-3 flex flex-col items-center">
              <video
                src={previewUrl}
                controls
                playsInline
                className="w-full max-h-[68vh] rounded-[12px] bg-black"
              >
                {subtitleUrl ? (
                  <track
                    kind="subtitles"
                    src={subtitleUrl}
                    srcLang="en"
                    label={subtitleName || "Subtitles"}
                    default
                  />
                ) : null}
              </video>
              <label className="text-xs text-[#9A9A9A] cursor-pointer hover:text-[#F2F2F2] underline">
                {subtitleName ? `Subtitles: ${subtitleName} (change)` : "Load local .srt / .vtt subtitles"}
                <input
                  type="file"
                  accept=".srt,.vtt"
                  className="sr-only"
                  onChange={(e) => void handleSubtitlePick(e)}
                />
              </label>
            </div>
          ) : kind === "audio" ? (
            <div className="w-full max-w-md py-8">
              <audio src={previewUrl} controls className="w-full" />
            </div>
          ) : kind === "pdf" ? (
            <iframe
              src={previewUrl}
              title={file.name}
              className="w-full h-[72vh] bg-white rounded-[12px]"
            />
          ) : kind === "text" ? (
            textError ? (
              <p className="text-sm text-[#FF9B9B]">{textError}</p>
            ) : textContent === null ? (
              <p className="text-sm text-[#9A9A9A]">Loading preview...</p>
            ) : (
              <RichTextViewer name={file.name} text={textContent} />
            )
          ) : kind === "zip" ? (
            zipError ? (
              <p className="text-sm text-[#FF9B9B]">{zipError}</p>
            ) : zipEntries === null ? (
              <p className="text-sm text-[#9A9A9A]">Reading archive contents...</p>
            ) : (
              <ZipEntriesViewer entries={zipEntries} />
            )
          ) : (
            <p className="text-sm text-[#9A9A9A]">
              Preview is not available for this file type. Use Download to open it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import type { FileItem } from "./api.ts";
import { RichTextViewer, ZipEntriesViewer, parseZipEntries, type ZipEntryInfo } from "./ui/RichViewer.tsx";
import { SmartVideoPlayer } from "./ui/SmartVideoPlayer.tsx";
import { captureCanvasThumb, getCachedThumb, setCachedThumb } from "./ui/thumbCache.ts";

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
    ["video/mp4", "video/webm", "video/x-matroska", "video/ogg"].includes(mime) ||
    ["mp4", "m4v", "webm", "mov", "mkv", "ogv"].includes(ext)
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

export default function PreviewModal({
  file,
  onClose,
  onDownload,
  onPrev,
  onNext,
}: PreviewModalProps) {
  const kind = getPreviewKind(file);
  const previewUrl = `/api/files/${file.id}/preview`;
  const absolutePreviewUrl =
    typeof window !== "undefined" ? `${window.location.origin}${previewUrl}` : previewUrl;

  const [textContent, setTextContent] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [zipEntries, setZipEntries] = useState<ZipEntryInfo[] | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);
  const imgCacheKey = `cloud:img:${file.id}:${file.size}`;
  const [cachedImg, setCachedImg] = useState<string | null>(() => getCachedThumb(imgCacheKey));
  const [fullImgLoaded, setFullImgLoaded] = useState(false);

  useEffect(() => {
    setCachedImg(getCachedThumb(imgCacheKey));
    setFullImgLoaded(false);
  }, [imgCacheKey]);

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
            <div className="relative flex items-center justify-center w-full max-h-[72vh] overflow-hidden rounded-[12px]">
              {cachedImg && !fullImgLoaded ? (
                <img
                  src={cachedImg}
                  alt={file.name}
                  className="max-w-full max-h-[72vh] object-contain rounded-[12px] blur-[3px] scale-[1.01]"
                />
              ) : null}
              <img
                src={previewUrl}
                alt={file.name}
                decoding="async"
                onLoad={(e) => {
                  setFullImgLoaded(true);
                  if (!cachedImg) {
                    const img = e.currentTarget;
                    const thumb = captureCanvasThumb(img, img.naturalWidth, img.naturalHeight, 320);
                    if (thumb) {
                      setCachedThumb(imgCacheKey, thumb);
                      setCachedImg(thumb);
                    }
                  }
                }}
                className={`max-w-full max-h-[72vh] object-contain rounded-[12px] transition-opacity duration-300 ${
                  fullImgLoaded
                    ? "opacity-100"
                    : cachedImg
                      ? "opacity-0 absolute inset-0 m-auto"
                      : "opacity-100"
                }`}
              />
            </div>
          ) : kind === "video" ? (
            <SmartVideoPlayer
              src={previewUrl}
              name={file.name}
              posterCacheKey={`cloud:vid:${file.id}:${file.size}`}
              externalUrl={absolutePreviewUrl}
              onDownload={() => onDownload(file)}
            />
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

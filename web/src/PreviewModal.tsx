import { useEffect, useState, type ChangeEvent } from "react";
import type { FileItem } from "./api.ts";

interface PreviewModalProps {
  file: FileItem;
  onClose: () => void;
  onDownload: (file: FileItem) => void;
}

export function getPreviewKind(
  file: FileItem,
): "image" | "video" | "audio" | "pdf" | "text" | null {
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

export default function PreviewModal({ file, onClose, onDownload }: PreviewModalProps) {
  const kind = getPreviewKind(file);
  const previewUrl = `/api/files/${file.id}/preview`;

  const [textContent, setTextContent] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);
  const [subtitleName, setSubtitleName] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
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
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.name}`}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-white shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-950 truncate">{file.name}</h2>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(file)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-950 flex flex-col items-center justify-center p-4 min-h-[260px]">
          {kind === "image" ? (
            <img
              src={previewUrl}
              alt={file.name}
              className="max-w-full max-h-[72vh] object-contain rounded"
            />
          ) : kind === "video" ? (
            <div className="w-full space-y-3 flex flex-col items-center">
              <video
                src={previewUrl}
                controls
                playsInline
                className="w-full max-h-[68vh] rounded bg-black"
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
              <label className="text-xs text-slate-300 cursor-pointer hover:text-white underline">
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
              className="w-full h-[72vh] bg-white rounded"
            />
          ) : kind === "text" ? (
            <div className="w-full h-[70vh] overflow-auto rounded bg-white p-4 text-xs font-mono text-slate-900 whitespace-pre-wrap">
              {textError ? textError : textContent === null ? "Loading text..." : textContent}
            </div>
          ) : (
            <p className="text-sm text-slate-300">
              Preview is not available for this file type. Use Download to open it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

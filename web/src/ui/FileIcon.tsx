export type FileTypeKey =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "document"
  | "sheet"
  | "archive"
  | "code"
  | "other";

export interface FileTypeStyle {
  key: FileTypeKey;
  label: string;
  bg: string;
  text: string;
  border: string;
}

const FILE_TYPE_MAP: Record<FileTypeKey, FileTypeStyle> = {
  image: {
    key: "image",
    label: "Image",
    bg: "bg-[#FF7DA8]/15",
    text: "text-[#FF7DA8]",
    border: "border-[#FF7DA8]/30",
  },
  video: {
    key: "video",
    label: "Video",
    bg: "bg-[#CFC6FF]/15",
    text: "text-[#CFC6FF]",
    border: "border-[#CFC6FF]/30",
  },
  audio: {
    key: "audio",
    label: "Audio",
    bg: "bg-[#FF8A2A]/15",
    text: "text-[#FF8A2A]",
    border: "border-[#FF8A2A]/30",
  },
  pdf: {
    key: "pdf",
    label: "PDF",
    bg: "bg-[#FF5C5C]/15",
    text: "text-[#FF5C5C]",
    border: "border-[#FF5C5C]/30",
  },
  document: {
    key: "document",
    label: "Doc",
    bg: "bg-[#0A66F5]/15",
    text: "text-[#6BA5FF]",
    border: "border-[#0A66F5]/30",
  },
  sheet: {
    key: "sheet",
    label: "Sheet",
    bg: "bg-emerald-500/15",
    text: "text-emerald-400",
    border: "border-emerald-500/30",
  },
  archive: {
    key: "archive",
    label: "Archive",
    bg: "bg-[#FFB020]/15",
    text: "text-[#FFB020]",
    border: "border-[#FFB020]/30",
  },
  code: {
    key: "code",
    label: "Code",
    bg: "bg-teal-500/15",
    text: "text-teal-300",
    border: "border-teal-500/30",
  },
  other: {
    key: "other",
    label: "File",
    bg: "bg-[#2A2A2A]/60",
    text: "text-[#9A9A9A]",
    border: "border-[#2A2A2A]",
  },
};

export function getExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  return name.slice(dot + 1).toLowerCase().slice(0, 6);
}

export function getFileTypeKey(name: string, mimeType?: string | null): FileTypeKey {
  const mime = (mimeType ?? "").toLowerCase();
  const ext = getExtension(name);

  if (
    mime.startsWith("image/") ||
    ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "svg", "avif", "bmp"].includes(ext)
  ) {
    return "image";
  }
  if (mime.startsWith("video/") || ["mp4", "webm", "mkv", "mov", "avi", "m4v"].includes(ext)) {
    return "video";
  }
  if (mime.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "flac", "aac", "opus"].includes(ext)) {
    return "audio";
  }
  if (mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (
    ["csv", "xls", "xlsx", "ods", "tsv"].includes(ext) ||
    mime.includes("spreadsheet") ||
    mime === "text/csv"
  ) {
    return "sheet";
  }
  if (
    ["zip", "rar", "7z", "tar", "gz", "bz2", "xz"].includes(ext) ||
    mime.includes("zip") ||
    mime.includes("tar")
  ) {
    return "archive";
  }
  if (
    ["ts", "tsx", "js", "jsx", "json", "py", "go", "rs", "html", "css", "sh", "sql", "yaml", "yml", "xml", "excalidraw"].includes(ext)
  ) {
    return "code";
  }
  if (
    mime.startsWith("text/") ||
    ["doc", "docx", "txt", "md", "rtf", "odt", "ppt", "pptx"].includes(ext)
  ) {
    return "document";
  }
  return "other";
}

export function getFileTypeStyle(name: string, mimeType?: string | null): FileTypeStyle {
  return FILE_TYPE_MAP[getFileTypeKey(name, mimeType)];
}

interface FileIconProps {
  name: string;
  mimeType?: string | null;
  size?: "sm" | "md" | "lg";
  showExt?: boolean;
}

export function FileIcon({ name, mimeType, size = "md", showExt = false }: FileIconProps) {
  const style = getFileTypeStyle(name, mimeType);
  const ext = getExtension(name).toUpperCase();

  const boxClass =
    size === "lg"
      ? "h-14 w-14 rounded-[18px]"
      : size === "sm"
        ? "h-8 w-8 rounded-[10px]"
        : "h-10 w-10 rounded-[12px]";
  const iconClass = size === "lg" ? "h-7 w-7" : size === "sm" ? "h-4 w-4" : "h-5 w-5";

  return (
    <div className="inline-flex items-center gap-2 shrink-0">
      <span
        className={`inline-flex items-center justify-center border ${boxClass} ${style.bg} ${style.text} ${style.border}`}
        aria-hidden="true"
      >
        {style.key === "image" ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" stroke="none" />
            <path d="M21 15l-5-5L5 20" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : style.key === "video" ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
            <rect x="3" y="5" width="18" height="14" rx="3" />
            <path d="M10 9l5 3-5 3V9Z" fill="currentColor" stroke="none" />
          </svg>
        ) : style.key === "audio" ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
            <path d="M9 18V5l12-2v13" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
        ) : style.key === "archive" ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
            <rect x="4" y="3" width="16" height="5" rx="1.5" />
            <path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
            <path d="M10 13h4" strokeLinecap="round" />
          </svg>
        ) : style.key === "code" ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
            <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" strokeLinejoin="round" />
            <path d="M14 3v5h5M9 13h6M9 17h4" strokeLinecap="round" />
          </svg>
        )}
      </span>
      {showExt && ext ? (
        <span className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--color-muted)]">
          {ext}
        </span>
      ) : null}
    </div>
  );
}

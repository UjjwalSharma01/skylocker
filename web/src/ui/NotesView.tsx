import { useMemo, useState } from "react";
import { RichTextViewer } from "./RichViewer.tsx";

export interface SavedNoteSummary {
  id: string | number;
  name: string;
  size: number;
  createdAt: number;
}

interface NotesViewProps {
  /** Existing .md / .txt notes already saved in the user's drive */
  existingNotes: SavedNoteSummary[];
  /** Whether auto-expiry ("Delete note after") is supported (Cloud supports it) */
  supportsExpiry?: boolean;
  /** Optional list of folders so the user can choose where to save the note */
  folders?: Array<{ id: string | number; name: string }>;
  defaultFolderId?: string | number | null;
  saving: boolean;
  formatSize: (bytes: number) => string;
  onSave: (input: {
    title: string;
    content: string;
    file: File;
    expiresHours: number | null;
    folderId: string | number | null;
  }) => Promise<void>;
  onOpenNote: (id: string | number) => void;
}

const EXPIRY_OPTIONS = [
  { label: "Never", value: "" },
  { label: "1h", value: "1" },
  { label: "24h", value: "24" },
  { label: "7d", value: "168" },
  { label: "30d", value: "720" },
] as const;

function slugifyTitle(raw: string): string {
  const clean = raw
    .trim()
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 72);
  if (clean) return clean.endsWith(".md") || clean.endsWith(".txt") ? clean : `${clean}.md`;
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "-");
  return `Note ${stamp}.md`;
}

export function NotesView({
  existingNotes,
  supportsExpiry = false,
  folders = [],
  defaultFolderId = null,
  saving,
  formatSize,
  onSave,
  onOpenNote,
}: NotesViewProps) {
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [expiresHours, setExpiresHours] = useState("");
  const [folderId, setFolderId] = useState<string | number | "">(
    defaultFolderId ?? "",
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const trimmed = content.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    return { words, chars: content.length };
  }, [content]);

  const canSave = (title.trim().length > 0 || content.trim().length > 0) && !saving;

  const previewMarkdown = useMemo(() => {
    const heading = title.trim() ? `# ${title.trim()}\n\n` : "";
    return `${heading}${content || "_Nothing written yet._"}`;
  }, [title, content]);

  async function handleSave() {
    if (!canSave) return;
    setLocalError(null);
    const fileName = slugifyTitle(title);
    const body = title.trim()
      ? `# ${title.trim()}\n\n${content}`
      : content;
    const file = new File([body], fileName, { type: "text/markdown;charset=utf-8" });
    try {
      await onSave({
        title: title.trim() || fileName.replace(/\.(md|txt)$/i, ""),
        content: body,
        file,
        expiresHours: supportsExpiry && expiresHours ? Number(expiresHours) : null,
        folderId: folderId === "" ? null : folderId,
      });
      setTitle("");
      setContent("");
      setMode("write");
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not save note.");
    }
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="space-y-1">
        <p className="text-xs font-medium text-[#9A9A9A]">New note</p>
        <h1 className="font-display font-semibold text-3xl sm:text-4xl text-[var(--color-ink)]">
          Write it down.
        </h1>
        <p className="text-xs sm:text-sm text-[#8F8F8F]">
          Text, links, and snippets saved directly to your drive like any other file.
        </p>
      </div>

      {/* Editor + Controls */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-[1fr_290px] items-start">
        {/* Left editor card */}
        <div className="rounded-[18px] border border-[#222222] bg-[#0F0F0F] overflow-hidden flex flex-col min-h-[420px]">
          <div className="px-4 py-2.5 border-b border-[#1D1D1D] flex items-center justify-between gap-3">
            <span className="text-[11px] font-medium text-[#707070] truncate">
              {title.trim() ? slugifyTitle(title) : "Untitled note.md"}
            </span>
            <div className="inline-flex rounded-[9px] border border-[#242424] bg-[#0A0A0A] p-0.5 text-xs shrink-0">
              <button
                type="button"
                onClick={() => setMode("write")}
                className={`rounded-[7px] px-3 py-1 font-medium transition-colors cursor-pointer ${
                  mode === "write"
                    ? "bg-[#222226] text-[#F2F2F2]"
                    : "text-[#8A8A8A] hover:text-[#F2F2F2]"
                }`}
              >
                Write
              </button>
              <button
                type="button"
                onClick={() => setMode("preview")}
                className={`rounded-[7px] px-3 py-1 font-medium transition-colors cursor-pointer ${
                  mode === "preview"
                    ? "bg-[#222226] text-[#F2F2F2]"
                    : "text-[#8A8A8A] hover:text-[#F2F2F2]"
                }`}
              >
                Preview
              </button>
            </div>
          </div>

          {mode === "write" ? (
            <div className="flex-1 flex flex-col p-5 gap-3 bg-[#09090B]">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Untitled note"
                maxLength={100}
                className="w-full bg-transparent text-2xl font-display font-semibold text-[#F2F2F2] placeholder:text-[#4D4D52] focus:outline-none"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Start writing..."
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleSave();
                  }
                }}
                className="w-full flex-1 min-h-[290px] bg-transparent text-sm leading-relaxed text-[#E5E5E5] placeholder:text-[#55555C] focus:outline-none resize-y"
              />
            </div>
          ) : (
            <div className="flex-1 min-h-[340px] p-5 bg-[#09090B] overflow-auto">
              <RichTextViewer name="note.md" text={previewMarkdown} />
            </div>
          )}

          <div className="px-4 py-2.5 border-t border-[#1D1D1D] flex items-center justify-between text-[11px] text-[#7A7A7A] tabular-nums">
            <span>
              {stats.words} {stats.words === 1 ? "word" : "words"}
            </span>
            <span>
              {stats.chars} {stats.chars === 1 ? "character" : "characters"}
            </span>
          </div>
        </div>

        {/* Right sidebar controls */}
        <div className="space-y-3">
          {supportsExpiry ? (
            <div className="rounded-[16px] border border-[#222222] bg-[#0F0F0F] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#E5E5E5]">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-3.5 w-3.5 text-[#9A9A9A]"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path strokeLinecap="round" d="M12 7v5l3 2" />
                </svg>
                <span>Delete note after</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EXPIRY_OPTIONS.map((opt) => {
                  const active = expiresHours === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setExpiresHours(opt.value)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-[#0A66F5] text-[#F2F2F2]"
                          : "border border-[#2A2A2A] bg-[#0A0A0A] text-[#A8A8A8] hover:text-[#F2F2F2]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {folders.length > 0 ? (
            <div className="rounded-[16px] border border-[#222222] bg-[#0F0F0F] p-4 space-y-2">
              <label htmlFor="note-folder" className="block text-xs font-medium text-[#E5E5E5]">
                Save to folder
              </label>
              <select
                id="note-folder"
                value={String(folderId)}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) setFolderId("");
                  else {
                    const match = folders.find((f) => String(f.id) === val);
                    setFolderId(match ? match.id : "");
                  }
                }}
                className="w-full h-9 rounded-[10px] border border-[#2A2A2A] bg-[#0A0A0A] px-2.5 text-xs text-[#F2F2F2] focus:border-[#0A66F5] focus:outline-none"
              >
                <option value="">Auto (Documents)</option>
                {folders.map((f) => (
                  <option key={String(f.id)} value={String(f.id)}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {localError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-3.5 py-2 text-xs text-[#FF9B9B]"
            >
              {localError}
            </div>
          ) : null}

          <button
            type="button"
            disabled={!canSave}
            onClick={() => void handleSave()}
            className="w-full h-11 rounded-[14px] bg-[#0A66F5] text-[#F2F2F2] text-sm font-medium hover:bg-[#1E75FF] disabled:bg-[#1D1D21] disabled:text-[#666] transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {saving ? "Saving note…" : "Save note"}
          </button>

          <p className="text-[11px] text-[#7A7A7A] leading-relaxed px-1">
            Notes are saved as <code className="text-[#9A9A9A]">.md</code> files — open them from My Drive, share a link, or move them into a folder.
          </p>
        </div>
      </div>

      {/* Saved notes list */}
      {existingNotes.length > 0 ? (
        <section className="space-y-2.5 pt-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-[#8A8A8A] px-0.5">
            Saved notes ({existingNotes.length})
          </h2>
          <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {existingNotes.map((n) => (
              <button
                key={String(n.id)}
                type="button"
                onClick={() => onOpenNote(n.id)}
                className="rounded-[14px] border border-[#222222] bg-[#0F0F0F] hover:bg-[#161616] hover:border-[#323232] px-4 py-3 text-left transition-colors cursor-pointer space-y-1"
              >
                <p className="text-sm font-medium text-[#F2F2F2] truncate">{n.name}</p>
                <p className="text-[11px] text-[#7A7A7A] tabular-nums">
                  {formatSize(n.size)} · {new Date(n.createdAt).toLocaleDateString()}
                </p>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

import { useMemo, useState, type ReactNode } from "react";

export interface ZipEntryInfo {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  isDir: boolean;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/**
 * Parses ZIP Central Directory entries in pure TypeScript (no decompression, zero packages).
 */
export function parseZipEntries(bytes: Uint8Array): ZipEntryInfo[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.byteLength;
  if (len < 22) throw new Error("File is too small to be a valid ZIP archive.");

  // Find End of Central Directory signature (0x06054b50) within last 65557 bytes.
  const minOffset = Math.max(0, len - 65557);
  let eocdOffset = -1;
  for (let i = len - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error("Could not find ZIP directory header.");

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const entries: ZipEntryInfo[] = [];

  let pos = cdOffset;
  const maxEntries = Math.min(totalEntries, 2000);
  for (let i = 0; i < maxEntries && pos + 46 <= len; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const nameStart = pos + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > len) break;
    const name = decoder.decode(bytes.subarray(nameStart, nameEnd));
    entries.push({
      name,
      compressedSize,
      uncompressedSize,
      isDir: name.endsWith("/"),
    });
    pos = nameEnd + extraLen + commentLen;
  }

  return entries;
}

/** Parses RFC-4180 style CSV text (handles quoted commas and escaped quotes). */
export function parseCsv(text: string, maxRows = 500): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = "";
      if (rows.length >= maxRows + 1) break;
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

function renderInlineMarkdown(line: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(line)) !== null) {
    if (match.index > last) nodes.push(line.slice(last, match.index));
    const tok = match[0];
    if (tok.startsWith("`")) {
      nodes.push(
        <code key={key++} className="rounded bg-[#242424] px-1.5 py-0.5 font-mono text-[11px] text-[#CFC6FF]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith("**")) {
      nodes.push(<strong key={key++} className="font-semibold text-[#F2F2F2]">{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("*")) {
      nodes.push(<em key={key++} className="italic">{tok.slice(1, -1)}</em>);
    } else if (tok.startsWith("[")) {
      const m = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(tok);
      if (m) {
        nodes.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#58A6FF] hover:underline"
          >
            {m[1]}
          </a>,
        );
      } else {
        nodes.push(tok);
      }
    }
    last = pattern.lastIndex;
  }
  if (last < line.length) nodes.push(line.slice(last));
  return nodes;
}

export function RichTextViewer({ name, text }: { name: string; text: string }) {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const [csvFilter, setCsvFilter] = useState("");
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [rawMode, setRawMode] = useState(false);

  const prettyJson = useMemo(() => {
    if (ext !== "json") return null;
    try {
      return JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      return null;
    }
  }, [ext, text]);

  const csvRows = useMemo(() => (ext === "csv" ? parseCsv(text) : []), [ext, text]);

  if (ext === "csv" && !rawMode && csvRows.length > 0) {
    const header = csvRows[0];
    const q = csvFilter.trim().toLowerCase();
    let body = csvRows.slice(1);
    if (q) {
      body = body.filter((r) => r.some((cell) => cell.toLowerCase().includes(q)));
    }
    if (sortCol !== null) {
      body = [...body].sort((a, b) => {
        const av = a[sortCol] ?? "";
        const bv = b[sortCol] ?? "";
        const an = Number(av);
        const bn = Number(bv);
        const cmp = Number.isFinite(an) && Number.isFinite(bn) && av !== "" && bv !== ""
          ? an - bn
          : av.localeCompare(bv);
        return sortAsc ? cmp : -cmp;
      });
    }
    return (
      <div className="w-full h-[70vh] flex flex-col rounded-[12px] bg-[#161616] border border-[#2A2A2A] overflow-hidden">
        <div className="px-3 py-2 border-b border-[#2A2A2A] flex items-center justify-between gap-2">
          <input
            type="text"
            value={csvFilter}
            onChange={(e) => setCsvFilter(e.target.value)}
            placeholder="Filter rows..."
            className="flex-1 max-w-xs rounded-[8px] border border-[#2A2A2A] bg-[#0B0B0B] px-2.5 py-1 text-xs text-[#F2F2F2] placeholder:text-[#9A9A9A]/60 focus:border-[#0A66F5] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setRawMode(true)}
            className="text-[11px] text-[#9A9A9A] hover:text-[#F2F2F2] cursor-pointer"
          >
            Raw text
          </button>
        </div>
        <div className="flex-1 overflow-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="sticky top-0 bg-[#1E1E1E] border-b border-[#2A2A2A]">
              <tr>
                {header.map((col, idx) => (
                  <th
                    key={idx}
                    onClick={() => {
                      if (sortCol === idx) setSortAsc((v) => !v);
                      else {
                        setSortCol(idx);
                        setSortAsc(true);
                      }
                    }}
                    className="px-3 py-2 font-semibold text-[#F2F2F2] whitespace-nowrap cursor-pointer hover:bg-[#2A2A2A]"
                  >
                    {col || `Col ${idx + 1}`}{" "}
                    {sortCol === idx ? (sortAsc ? "↑" : "↓") : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2A2A]/70">
              {body.map((row, ri) => (
                <tr key={ri} className="hover:bg-[#1E1E1E]/60">
                  {header.map((_, ci) => (
                    <td key={ci} className="px-3 py-1.5 text-[#D4D4D4] whitespace-nowrap">
                      {row[ci] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (ext === "md" && !rawMode) {
    const lines = text.split(/\r?\n/);
    const blocks: ReactNode[] = [];
    let inFence = false;
    let fenceLines: string[] = [];
    lines.forEach((line, idx) => {
      if (line.startsWith("```")) {
        if (inFence) {
          blocks.push(
            <pre key={`code-${idx}`} className="rounded-[10px] bg-[#0B0B0B] border border-[#2A2A2A] p-3 text-xs font-mono text-[#E5E5E5] overflow-x-auto">
              <code>{fenceLines.join("\n")}</code>
            </pre>,
          );
          fenceLines = [];
          inFence = false;
        } else {
          inFence = true;
        }
        return;
      }
      if (inFence) {
        fenceLines.push(line);
        return;
      }
      if (line.startsWith("### ")) {
        blocks.push(<h3 key={idx} className="font-display font-semibold text-base text-[#F2F2F2] pt-2">{renderInlineMarkdown(line.slice(4))}</h3>);
      } else if (line.startsWith("## ")) {
        blocks.push(<h2 key={idx} className="font-display font-semibold text-xl text-[#F2F2F2] pt-3">{renderInlineMarkdown(line.slice(3))}</h2>);
      } else if (line.startsWith("# ")) {
        blocks.push(<h1 key={idx} className="font-display font-semibold text-2xl text-[#F2F2F2] pt-2">{renderInlineMarkdown(line.slice(2))}</h1>);
      } else if (line.startsWith("> ")) {
        blocks.push(<blockquote key={idx} className="border-l-2 border-[#0A66F5] pl-3 text-[#C4C4C4] italic">{renderInlineMarkdown(line.slice(2))}</blockquote>);
      } else if (/^[-*]\s+/.test(line)) {
        blocks.push(<p key={idx} className="pl-4 text-[#D4D4D4]">• {renderInlineMarkdown(line.replace(/^[-*]\s+/, ""))}</p>);
      } else if (line.trim() === "") {
        blocks.push(<div key={idx} className="h-2" />);
      } else {
        blocks.push(<p key={idx} className="text-[#D4D4D4] leading-relaxed">{renderInlineMarkdown(line)}</p>);
      }
    });
    return (
      <div className="w-full h-[70vh] flex flex-col rounded-[12px] bg-[#161616] border border-[#2A2A2A] overflow-hidden">
        <div className="px-4 py-2 border-b border-[#2A2A2A] flex items-center justify-between text-[11px] text-[#9A9A9A]">
          <span>Markdown preview</span>
          <button type="button" onClick={() => setRawMode(true)} className="hover:text-[#F2F2F2] cursor-pointer">
            Raw text
          </button>
        </div>
        <div className="flex-1 overflow-auto p-5 text-sm space-y-1.5">{blocks}</div>
      </div>
    );
  }

  return (
    <div className="w-full h-[70vh] flex flex-col rounded-[12px] bg-[#161616] border border-[#2A2A2A] overflow-hidden">
      {(ext === "md" || ext === "csv" || prettyJson !== null) ? (
        <div className="px-4 py-2 border-b border-[#2A2A2A] flex items-center justify-between text-[11px] text-[#9A9A9A]">
          <span>{prettyJson !== null ? "JSON formatted" : "Raw text"}</span>
          {(ext === "md" || ext === "csv") ? (
            <button type="button" onClick={() => setRawMode(false)} className="hover:text-[#F2F2F2] cursor-pointer">
              Formatted view
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="flex-1 overflow-auto p-4 text-xs font-mono text-[#F2F2F2] whitespace-pre-wrap">
        {prettyJson !== null ? prettyJson : text}
      </div>
    </div>
  );
}

export function ZipEntriesViewer({ entries }: { entries: ZipEntryInfo[] }) {
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const visible = q ? entries.filter((e) => e.name.toLowerCase().includes(q)) : entries;
  const totalSize = entries.reduce((sum, e) => sum + e.uncompressedSize, 0);

  return (
    <div className="w-full h-[70vh] flex flex-col rounded-[12px] bg-[#161616] border border-[#2A2A2A] overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#2A2A2A] flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#9A9A9A] tabular-nums">
          {entries.length} {entries.length === 1 ? "item" : "items"} · {formatBytes(totalSize)} uncompressed
        </span>
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search inside archive..."
          className="rounded-[8px] border border-[#2A2A2A] bg-[#0B0B0B] px-2.5 py-1 text-xs text-[#F2F2F2] placeholder:text-[#9A9A9A]/60 focus:border-[#0A66F5] focus:outline-none"
        />
      </div>
      <div className="flex-1 overflow-auto divide-y divide-[#2A2A2A]/60 text-xs">
        {visible.map((e, idx) => (
          <div key={`${e.name}-${idx}`} className="px-4 py-2 flex items-center justify-between gap-3">
            <span className={`truncate font-mono ${e.isDir ? "text-[#FFD59A]" : "text-[#F2F2F2]"}`}>
              {e.name}
            </span>
            <span className="shrink-0 text-[#9A9A9A] tabular-nums">
              {e.isDir ? "folder" : formatBytes(e.uncompressedSize)}
            </span>
          </div>
        ))}
        {visible.length === 0 ? (
          <div className="p-6 text-center text-[#9A9A9A]">No matching files in archive.</div>
        ) : null}
      </div>
    </div>
  );
}

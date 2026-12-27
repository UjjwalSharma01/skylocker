import { useMemo } from "react";

export interface StorageBreakdownItem {
  label: string;
  bytes: number;
}

export interface UploadTimestampItem {
  timestamp: number;
  bytes: number;
}

interface StorageOverviewProps {
  totalBytes: number;
  fileCount: number;
  categories: StorageBreakdownItem[];
  uploads: UploadTimestampItem[];
  formatSize: (bytes: number) => string;
  subtitle?: string;
}

const SLICE_COLORS = [
  "#F2F2F2",
  "#0A66F5",
  "#6B9CE0",
  "#3B5B9A",
  "#71717A",
  "#3F3F46",
];

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function StorageOverview({
  totalBytes,
  fileCount,
  categories,
  uploads,
  formatSize,
  subtitle,
}: StorageOverviewProps) {
  const nonZeroCats = useMemo(
    () => categories.filter((c) => c.bytes > 0).slice(0, 6),
    [categories],
  );

  // Build SVG donut arcs
  const size = 128;
  const stroke = 11;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const arcs = useMemo(() => {
    const sum = nonZeroCats.reduce((acc, c) => acc + c.bytes, 0);
    if (sum <= 0) return [];
    let offset = 0;
    return nonZeroCats.map((cat, idx) => {
      const frac = cat.bytes / sum;
      const len = Math.max(frac * circumference, 2);
      const item = {
        label: cat.label,
        color: SLICE_COLORS[idx % SLICE_COLORS.length],
        dasharray: `${len} ${circumference}`,
        dashoffset: -offset,
      };
      offset += frac * circumference;
      return item;
    });
  }, [nonZeroCats, circumference]);

  // Build rolling last 7 days upload bar chart
  const dayBars = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today.getTime() - (6 - i) * 24 * 60 * 60 * 1000);
      return {
        key: `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
        label: DAY_NAMES[d.getDay()],
        count: 0,
        bytes: 0,
        isToday: i === 6,
      };
    });
    const map = new Map(days.map((d) => [d.key, d]));
    for (const u of uploads) {
      if (!Number.isFinite(u.timestamp) || u.timestamp <= 0) continue;
      const d = new Date(u.timestamp);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const bucket = map.get(key);
      if (bucket) {
        bucket.count += 1;
        bucket.bytes += u.bytes || 0;
      }
    }
    const maxBytes = Math.max(0, ...days.map((d) => d.bytes));
    const maxCount = Math.max(0, ...days.map((d) => d.count));
    return days.map((d) => {
      const ratio =
        maxBytes > 0 ? d.bytes / maxBytes : maxCount > 0 ? d.count / maxCount : 0;
      return {
        ...d,
        heightPct: d.count > 0 ? Math.max(14, Math.round(ratio * 100)) : 5,
      };
    });
  }, [uploads]);

  return (
    <section className="grid gap-3.5 grid-cols-1 lg:grid-cols-2">
      {/* Left card: Storage donut */}
      <div className="rounded-[18px] border border-[#222222] bg-[#0F0F0F] p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F2F2F2]">Storage</h2>
          <span className="text-xs text-[#7A7A7A]">
            {subtitle ?? "Used"}
          </span>
        </div>

        <div className="flex items-center gap-6 sm:gap-8 min-w-0">
          {/* SVG Donut */}
          <div className="relative h-[128px] w-[128px] shrink-0">
            <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" aria-hidden="true">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#1F1F23"
                strokeWidth={stroke}
              />
              {arcs.map((arc) => (
                <circle
                  key={arc.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={stroke}
                  strokeDasharray={arc.dasharray}
                  strokeDashoffset={arc.dashoffset}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span className="font-display font-semibold text-xl text-[#F2F2F2] tabular-nums leading-tight">
                {formatSize(totalBytes)}
              </span>
              <span className="text-[11px] text-[#7A7A7A] tabular-nums mt-0.5">
                {fileCount} {fileCount === 1 ? "file" : "files"}
              </span>
            </div>
          </div>

          {/* Category breakdown legend */}
          <div className="flex-1 min-w-0 space-y-2.5 text-xs">
            {nonZeroCats.length === 0 ? (
              <p className="text-[#707070]">No files stored yet.</p>
            ) : (
              nonZeroCats.map((cat, idx) => (
                <div key={cat.label} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 min-w-0 text-[#D4D4D4]">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{cat.label}</span>
                  </span>
                  <span className="text-[#F2F2F2] tabular-nums shrink-0 font-medium">
                    {formatSize(cat.bytes)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Right card: Uploads last 7 days */}
      <div className="rounded-[18px] border border-[#222222] bg-[#0F0F0F] p-5 flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F2F2F2]">Uploads</h2>
          <span className="text-xs text-[#7A7A7A]">Last 7 days</span>
        </div>

        <div className="h-[128px] grid grid-cols-7 gap-2.5 items-end pt-2">
          {dayBars.map((day) => (
            <div
              key={day.key}
              className="flex flex-col items-center gap-2 h-full justify-end"
              title={`${day.label}: ${day.count} ${day.count === 1 ? "upload" : "uploads"} (${formatSize(day.bytes)})`}
            >
              <div className="w-full flex-1 flex items-end">
                <div
                  style={{ height: `${day.heightPct}%` }}
                  className={`w-full rounded-t-[7px] transition-all ${
                    day.isToday
                      ? "bg-[#2C2C33] border-t-2 border-[#0A66F5]"
                      : day.count > 0
                        ? "bg-gradient-to-b from-[#34343B] to-[#1D1D22]"
                        : "bg-[#1A1A1E]"
                  }`}
                />
              </div>
              <span
                className={`text-[11px] leading-none ${
                  day.isToday ? "text-[#F2F2F2] font-medium" : "text-[#7A7A7A]"
                }`}
              >
                {day.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

interface FolderPalette {
  back: string;
  front: string;
  stroke: string;
  icon: "image" | "video" | "music" | "briefcase" | "lock" | "heart";
}

const PALETTES: Record<string, FolderPalette> = {
  rose: {
    back: "#A67F91",
    front: "#CFAAB9",
    stroke: "#F6ECF0",
    icon: "image",
  },
  sage: {
    back: "#82A387",
    front: "#ACC8B0",
    stroke: "#ECF4EE",
    icon: "briefcase",
  },
  sand: {
    back: "#A88867",
    front: "#CEB08E",
    stroke: "#F7F0E8",
    icon: "video",
  },
  blue: {
    back: "#3F73BA",
    front: "#6B9CE0",
    stroke: "#EBF3FF",
    icon: "music",
  },
  sky: {
    back: "#0E56C4",
    front: "#3B82F6",
    stroke: "#E6F0FF",
    icon: "lock",
  },
};

function pickPalette(name: string, encrypted?: boolean, locked?: boolean): FolderPalette {
  if (encrypted || locked) return PALETTES.sky;
  const lower = name.trim().toLowerCase();
  if (/(photo|image|pic|camera|gallery|shot|art|cat)/.test(lower)) return PALETTES.rose;
  if (/(video|movie|clip|film|launch|reel|edit)/.test(lower)) return PALETTES.sand;
  if (/(music|audio|song|sound|track|pod)/.test(lower)) return PALETTES.blue;
  if (/(doc|work|client|pdf|note|file|project|report)/.test(lower)) return PALETTES.sage;

  // Deterministic subtle tint for custom folders
  let hash = 0;
  for (let i = 0; i < lower.length; i++) hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  const pool = [PALETTES.blue, PALETTES.sage, PALETTES.sand, PALETTES.rose];
  return pool[hash % pool.length];
}

export function FolderCardArt({
  name,
  encrypted,
  locked,
  className = "h-[62px] w-[82px] shrink-0",
}: {
  name: string;
  encrypted?: boolean;
  locked?: boolean;
  className?: string;
}) {
  const palette = pickPalette(name, encrypted, locked);

  return (
    <svg
      viewBox="0 0 88 68"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Back folder tab */}
      <path
        d="M6 14C6 10.686 8.686 8 12 8H30.5C32.4 8 34.18 8.9 35.3 10.42L38.2 14.34C38.76 15.1 39.65 15.55 40.6 15.55H76C79.314 15.55 82 18.236 82 21.55V54C82 57.314 79.314 60 76 60H12C8.686 60 6 57.314 6 54V14Z"
        fill={palette.back}
      />

      {/* Peeking white paper sheet 1 */}
      <g transform="rotate(-4 30 22)">
        <rect x="14" y="13" width="28" height="22" rx="3" fill="#F4F4F5" />
        <rect x="18" y="17.5" width="14" height="2" rx="1" fill="#A1A1AA" />
        <rect x="18" y="22" width="19" height="1.5" rx="0.75" fill="#D4D4D8" />
        <rect x="18" y="25.5" width="12" height="1.5" rx="0.75" fill="#D4D4D8" />
      </g>

      {/* Peeking white paper sheet 2 */}
      <g transform="rotate(3 56 22)">
        <rect x="40" y="12" width="32" height="24" rx="3" fill="#FFFFFF" />
        <rect x="44.5" y="16.5" width="16" height="2" rx="1" fill="#9CA3AF" />
        <rect x="44.5" y="21" width="22" height="1.5" rx="0.75" fill="#D1D5DB" />
        <rect x="44.5" y="24.5" width="15" height="1.5" rx="0.75" fill="#D1D5DB" />
      </g>

      {/* Front folder body */}
      <rect x="4" y="26" width="80" height="36" rx="7" fill={palette.front} />
      <rect
        x="4.5"
        y="26.5"
        width="79"
        height="35"
        rx="6.5"
        stroke="white"
        strokeOpacity="0.18"
      />

      {/* Centered stamped icon on front flap */}
      <g
        transform="translate(36 36)"
        stroke={palette.stroke}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {palette.icon === "lock" ? (
          <>
            <rect x="2" y="7" width="12" height="8" rx="2" />
            <path d="M5 7V5a3 3 0 0 1 6 0v2" />
          </>
        ) : palette.icon === "video" ? (
          <>
            <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
            <path d="m6.5 5.5 4 2.5-4 2.5v-5Z" />
          </>
        ) : palette.icon === "music" ? (
          <>
            <path d="M6 12.5V4l7-1.5v8.5" />
            <circle cx="4" cy="12.5" r="2" />
            <circle cx="11" cy="11" r="2" />
          </>
        ) : palette.icon === "briefcase" ? (
          <>
            <rect x="1.5" y="4.5" width="13" height="9.5" rx="2" />
            <path d="M5.5 4.5V3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5" />
          </>
        ) : palette.icon === "image" ? (
          <>
            <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
            <circle cx="5.5" cy="6" r="1.2" />
            <path d="m2.5 11.5 3.5-3.5 2.5 2.5 2-2 3 3" />
          </>
        ) : (
          <path d="M8 13.5S2.5 10 2.5 5.9a3 3 0 0 1 5.5-1.6A3 3 0 0 1 13.5 5.9C13.5 10 8 13.5 8 13.5Z" />
        )}
      </g>
    </svg>
  );
}

export function getExtBadge(name: string): string {
  const idx = name.lastIndexOf(".");
  if (idx <= 0 || idx === name.length - 1) return "FILE";
  const ext = name.slice(idx + 1).replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return ext ? ext.slice(0, 4) : "FILE";
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return "Yesterday";
  if (diffDay < 30) return `${diffDay} days ago`;
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}

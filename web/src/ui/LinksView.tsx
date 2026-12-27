import { useMemo, useState } from "react";
import type { ManagedShareLink } from "../api.ts";
import { NEVER_EXPIRES_AT } from "./ShareModal.tsx";

type FilterKey =
  | "all"
  | "active"
  | "expired"
  | "revoked"
  | "restricted"
  | "limit"
  | "password";

interface LinksViewProps {
  links: ManagedShareLink[];
  loading: boolean;
  busy: boolean;
  onRefresh: () => void;
  onRevoke: (link: ManagedShareLink) => void;
  onBulkRevoke: (links: ManagedShareLink[]) => void;
  onOpenTarget: (link: ManagedShareLink) => void;
}

function isLinkActive(l: ManagedShareLink): boolean {
  return !l.revoked && !l.expired && !l.limitReached && !l.restricted;
}

function formatExpiryShort(link: ManagedShareLink): string {
  if (link.neverExpires || link.expiresAt >= NEVER_EXPIRES_AT) return "Never expires";
  const diffMs = link.expiresAt - Date.now();
  if (diffMs <= 0) return "Expired";
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `Expires in ${Math.max(1, diffMin)}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 48) return `Expires in ${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 365) return `Expires in ${diffDay}d`;
  return `Expires ${new Date(link.expiresAt).toLocaleDateString()}`;
}

export function LinksView({
  links,
  loading,
  busy,
  onRefresh,
  onRevoke,
  onBulkRevoke,
  onOpenTarget,
}: LinksViewProps) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  const rowKey = (l: ManagedShareLink) => `${l.kind}:${l.targetId}:${l.id}`;

  const counts = useMemo(() => {
    let active = 0;
    let expired = 0;
    let revoked = 0;
    let restricted = 0;
    let limit = 0;
    let password = 0;
    for (const l of links) {
      if (isLinkActive(l)) active++;
      if (l.expired) expired++;
      if (l.revoked) revoked++;
      if (l.restricted || l.revokedReason === "reports") restricted++;
      if (l.limitReached) limit++;
      if (l.hasPassword) password++;
    }
    return {
      all: links.length,
      active,
      expired,
      revoked,
      restricted,
      limit,
      password,
    };
  }, [links]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return links.filter((l) => {
      if (filter === "active" && !isLinkActive(l)) return false;
      if (filter === "expired" && !l.expired) return false;
      if (filter === "revoked" && !l.revoked) return false;
      if (filter === "restricted" && !l.restricted && l.revokedReason !== "reports") return false;
      if (filter === "limit" && !l.limitReached) return false;
      if (filter === "password" && !l.hasPassword) return false;
      if (!q) return true;
      return (
        l.targetName.toLowerCase().includes(q) ||
        (l.label || "").toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q)
      );
    });
  }, [links, filter, query]);

  const selectedLinks = useMemo(
    () => filtered.filter((l) => isLinkActive(l) && selectedKeys.includes(rowKey(l))),
    [filtered, selectedKeys],
  );

  function toggleKey(key: string) {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  const tabs: Array<{ id: FilterKey; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.all },
    { id: "active", label: "Active", count: counts.active },
    { id: "expired", label: "Expired", count: counts.expired },
    { id: "revoked", label: "Revoked", count: counts.revoked },
    { id: "restricted", label: "Restricted", count: counts.restricted },
    { id: "limit", label: "Limit reached", count: counts.limit },
    { id: "password", label: "Password", count: counts.password },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display font-semibold text-3xl sm:text-4xl text-[var(--color-ink)]">
            Links
          </h1>
          <p className="text-xs text-[#9A9A9A] tabular-nums">
            {counts.active} active of {counts.all}.
            {counts.restricted > 0 ? (
              <span className="ml-1.5 text-[#FF9B9B]">
                {counts.restricted} revoked due to persistent reports.
              </span>
            ) : (
              <span className="ml-1">Links stay off once revoked, expired, or reported.</span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="self-start sm:self-auto rounded-full border border-[#2A2A2A] bg-[#141414] px-3.5 py-1.5 text-xs font-medium text-[#D4D4D4] hover:bg-[#1E1E1E] disabled:opacity-50 transition-colors cursor-pointer"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {/* Filter pills + search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                  active
                    ? "bg-[#F2F2F2] text-[#0B0B0B]"
                    : "border border-[#262626] bg-[#101010] text-[#9A9A9A] hover:text-[#F2F2F2] hover:border-[#3A3A3A]"
                }`}
              >
                {tab.label} <span className={active ? "opacity-70" : "opacity-50"}>{tab.count}</span>
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search file, folder, or label..."
          className="h-9 w-full lg:w-64 rounded-full border border-[#262626] bg-[#101010] px-3.5 text-xs text-[#F2F2F2] placeholder:text-[#666] focus:border-[#0A66F5] focus:outline-none"
        />
      </div>

      {/* Bulk revoke bar */}
      {selectedLinks.length > 0 ? (
        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#0A66F5]/35 bg-[#0A66F5]/10 px-4 py-2.5 text-xs">
          <span className="text-[#F2F2F2] tabular-nums">
            {selectedLinks.length} {selectedLinks.length === 1 ? "link" : "links"} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedKeys([])}
              className="rounded-[9px] border border-[#2F2F2F] px-2.5 py-1 text-[#C8C8C8] hover:text-[#F2F2F2] cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onBulkRevoke(selectedLinks);
                setSelectedKeys([]);
              }}
              className="rounded-[9px] border border-[#FF5C5C]/45 bg-[#FF5C5C]/15 px-3 py-1 font-medium text-[#FF9B9B] hover:bg-[#FF5C5C]/25 disabled:opacity-50 cursor-pointer"
            >
              Revoke selected
            </button>
          </div>
        </div>
      ) : null}

      {/* Links list */}
      {loading && links.length === 0 ? (
        <div className="rounded-[18px] border border-[#222] bg-[#0F0F0F] p-10 text-center text-xs text-[#888]">
          Loading your share links…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[18px] border border-[#222] bg-[#0F0F0F] p-10 text-center space-y-1">
          <p className="text-sm font-medium text-[#E5E5E5]">
            {links.length === 0 ? "No share links yet" : "No links match this filter"}
          </p>
          <p className="text-xs text-[#7A7A7A]">
            {links.length === 0
              ? "Share any file or folder to manage and revoke its links here."
              : "Try another filter pill or search query."}
          </p>
        </div>
      ) : (
        <div className="rounded-[18px] border border-[#222] bg-[#0F0F0F] divide-y divide-[#1D1D1D] overflow-hidden">
          {filtered.map((link) => {
            const key = rowKey(link);
            const active = isLinkActive(link);
            const isSelected = selectedKeys.includes(key);
            const displayTitle = link.label?.trim() || link.targetName;
            const reportedRevoke = link.restricted || link.revokedReason === "reports";

            return (
              <div
                key={key}
                className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-[#141414] transition-colors"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                  <div className="w-5 shrink-0 flex items-center justify-center pt-1 sm:pt-0">
                    {active ? (
                      <input
                        type="checkbox"
                        aria-label={`Select link ${displayTitle}`}
                        checked={isSelected}
                        onChange={() => toggleKey(key)}
                        className="accent-[#0A66F5] h-3.5 w-3.5 cursor-pointer"
                      />
                    ) : null}
                  </div>

                  <span
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border ${
                      reportedRevoke
                        ? "border-[#FF5C5C]/30 bg-[#FF5C5C]/10 text-[#FF8A8A]"
                        : link.hasPassword || link.encrypted
                          ? "border-[#0A66F5]/30 bg-[#0A66F5]/12 text-[#6BA5FF]"
                          : "border-[#262626] bg-[#161616] text-[#9A9A9A]"
                    }`}
                    aria-hidden="true"
                  >
                    {link.hasPassword || link.encrypted ? (
                      <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
                        <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
                      </svg>
                    ) : link.kind === "folder" ? (
                      <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
                        <path d="M3 7a2 2 0 0 1 2-2h4.2a2 2 0 0 1 1.4.6l1.4 1.4H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11 4.93" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07L13 19.07" />
                      </svg>
                    )}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <span className="text-sm font-medium text-[#F2F2F2] truncate">
                        {displayTitle}
                      </span>
                      <code className="text-[11px] font-mono text-[#6E6E6E]">
                        /s/{link.id.slice(0, 8)}…
                      </code>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {reportedRevoke ? (
                        <span className="rounded-full border border-[#FF5C5C]/40 bg-[#FF5C5C]/12 px-2 py-0.5 font-medium text-[#FF9B9B]">
                          Revoked · Persistent reports
                        </span>
                      ) : link.revoked ? (
                        <span className="rounded-full border border-[#2F2F2F] bg-[#1C1C1C] px-2 py-0.5 text-[#9A9A9A]">
                          Revoked
                        </span>
                      ) : link.expired ? (
                        <span className="rounded-full border border-[#FFB020]/30 bg-[#FFB020]/10 px-2 py-0.5 text-[#FFD59A]">
                          Expired
                        </span>
                      ) : link.limitReached ? (
                        <span className="rounded-full border border-[#FFB020]/30 bg-[#FFB020]/10 px-2 py-0.5 text-[#FFD59A]">
                          Limit reached
                        </span>
                      ) : (
                        <span
                          className={`rounded-full px-2 py-0.5 tabular-nums ${
                            link.neverExpires
                              ? "border border-[#0A66F5]/35 bg-[#0A66F5]/12 text-[#9CC2FF]"
                              : "border border-[#2A2A2A] bg-[#161616] text-[#B8B8B8]"
                          }`}
                        >
                          {formatExpiryShort(link)}
                        </span>
                      )}

                      {link.hasPassword ? (
                        <span className="rounded-full border border-[#0A66F5]/30 bg-[#0A66F5]/12 px-2 py-0.5 text-[#9CC2FF]">
                          Password
                        </span>
                      ) : null}

                      {link.kind === "folder" ? (
                        <span className="rounded-full border border-[#2A2A2A] bg-[#161616] px-2 py-0.5 text-[#A8A8A8]">
                          Folder
                        </span>
                      ) : null}

                      {link.kind === "folder" && !link.allowDownload ? (
                        <span className="rounded-full border border-[#2A2A2A] bg-[#161616] px-2 py-0.5 text-[#A8A8A8]">
                          View only
                        </span>
                      ) : null}

                      {link.kind === "folder" && !link.allowPreview ? (
                        <span className="rounded-full border border-[#2A2A2A] bg-[#161616] px-2 py-0.5 text-[#8A8A8A]">
                          No preview
                        </span>
                      ) : null}

                      <span className="text-[#8A8A8A] tabular-nums">
                        {link.downloadCount}
                        {link.maxDownloads !== null ? ` / ${link.maxDownloads}` : ""}{" "}
                        {link.downloadCount === 1 && link.maxDownloads === null
                          ? "download"
                          : "downloads"}
                      </span>

                      <span className="rounded-full bg-[#191919] px-2 py-0.5 text-[#9A9A9A] truncate max-w-[180px]">
                        {link.targetName}
                      </span>
                    </div>

                    {reportedRevoke ? (
                      <p className="text-[11px] text-[#FF9B9B]/85">
                        Your link was automatically disabled due to persistent reports.
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Right actions */}
                <div className="flex shrink-0 items-center gap-2 pl-8 sm:pl-0">
                  <button
                    type="button"
                    onClick={() => onOpenTarget(link)}
                    className="rounded-[9px] border border-[#2C2C2C] bg-[#141414] px-3 py-1.5 text-xs font-medium text-[#D4D4D4] hover:bg-[#1F1F1F] hover:text-[#F2F2F2] transition-colors cursor-pointer"
                  >
                    Open {link.kind === "folder" ? "folder" : "file"}
                  </button>
                  {active ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRevoke(link)}
                      className="rounded-[9px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/8 px-3 py-1.5 text-xs font-medium text-[#FF8A8A] hover:bg-[#FF5C5C]/18 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      Revoke
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
